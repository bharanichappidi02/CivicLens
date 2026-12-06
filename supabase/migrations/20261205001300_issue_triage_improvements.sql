begin;

create table civic_issue.matching_policy (
  singleton boolean primary key default true check (singleton),
  radius_meters integer not null check (radius_meters between 50 and 100)
);
insert into civic_issue.matching_policy (radius_meters) values (100);

alter table public.reports add column location_accuracy_meters double precision
  check (location_accuracy_meters is null or (
    location_accuracy_meters between 0 and 100000 and latitude is not null and longitude is not null
  ));
grant insert (location_accuracy_meters) on public.reports to authenticated;

create table civic_issue.triage_events (
  id bigint generated always as identity primary key,
  issue_id uuid not null references civic_issue.issues,
  report_id uuid references public.reports,
  actor_id uuid references auth.users on delete set null,
  kind text not null check (kind in ('linked','unlinked','rejected','severity_confirmed','priority_override','priority_reset')),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  occurred_at timestamptz not null default clock_timestamp(),
  inputs jsonb not null
);
create index triage_events_issue_latest on civic_issue.triage_events (issue_id, id desc);
create unique index triage_rejected_pairs on civic_issue.triage_events (report_id, issue_id) where kind = 'rejected';
alter table civic_issue.matching_policy enable row level security;
alter table civic_issue.triage_events enable row level security;
revoke all on civic_issue.matching_policy, civic_issue.triage_events from public, anon, authenticated;

create function civic_issue.priority_inputs(target uuid, preferred text default null)
returns jsonb language sql stable set search_path = ''
as $$
  with facts as (
    select (select count(distinct r.reporter_id) from civic_issue.report_links l
      join public.reports r on r.id = l.report_id and r.category = i.category
      where l.issue_id = i.id and l.ended_at is null) as affected,
      (select c.severity::text from civic_issue.sla_cycles c where c.issue_id = i.id
        and c.severity is not null order by c.id desc limit 1) as severity
    from civic_issue.issues i where i.id = target
  ), previous as (
    select e.kind, e.inputs->>'override' as priority from civic_issue.triage_events e
    where e.issue_id = target and e.kind in ('priority_override', 'priority_reset') order by e.id desc limit 1
  ), decision as (
    select f.*, case when f.severity = 'high' then 'high'
      when f.severity = 'medium' or f.affected >= 3 then 'medium' else 'low' end as baseline,
      case when preferred = 'automatic' then null when preferred is not null then preferred
        else (select p.priority from previous p where p.kind = 'priority_override') end as override
    from facts f
  )
  select jsonb_build_object('affected', affected, 'severity', severity, 'automatic', baseline,
    'override', override, 'priority', coalesce(override, baseline)) from decision;
$$;

create function civic_issue.audit_issue_membership()
returns trigger language plpgsql set search_path = ''
as $$
begin
  insert into civic_issue.triage_events (issue_id, report_id, actor_id, kind, reason, inputs)
  values (new.issue_id, new.report_id, auth.uid(), 'linked', new.reason, civic_issue.priority_inputs(new.issue_id));
  return new;
end;
$$;
create trigger audit_issue_membership after insert on civic_issue.report_links
for each row execute function civic_issue.audit_issue_membership();

create function civic_issue.audit_confirmed_severity()
returns trigger language plpgsql set search_path = ''
as $$
begin
  insert into civic_issue.triage_events (issue_id, actor_id, kind, reason, inputs)
  values (new.issue_id, auth.uid(), 'severity_confirmed', 'Operator confirmed severity', civic_issue.priority_inputs(new.issue_id));
  return new;
end;
$$;
create trigger audit_confirmed_severity after update of severity on civic_issue.sla_cycles
for each row when (old.severity is distinct from new.severity) execute function civic_issue.audit_confirmed_severity();

create or replace function public.admin_suggest_report_issues(target_report uuid)
returns table (issue_id uuid, anchor_report_id uuid, distance_meters integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  origin extensions.geography;
  origin_category public.report_category;
  radius integer;
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  select radius_meters into strict radius from civic_issue.matching_policy where singleton;
  select extensions.st_setsrid(extensions.st_makepoint(r.longitude, r.latitude), 4326)::extensions.geography, r.category
    into origin, origin_category from public.reports r where r.id = target_report
    and r.longitude is not null and r.latitude is not null
    and (r.location_accuracy_meters is null or r.location_accuracy_meters <= radius);
  if not found then return; end if;
  return query select i.id, i.anchor_report_id, round(extensions.st_distance(origin, p.position))::integer
    from civic_issue.issue_points p join civic_issue.issues i on i.id = p.issue_id
    join public.reports anchor on anchor.id = i.anchor_report_id
    where i.anchor_report_id <> target_report and i.category = origin_category
      and i.state in ('new','triaged','assigned','in_progress')
      and (anchor.location_accuracy_meters is null or anchor.location_accuracy_meters <= radius)
      and extensions.st_dwithin(p.position, origin, radius)
      and not exists (select 1 from civic_issue.triage_events e where e.kind = 'rejected'
        and e.report_id = target_report and e.issue_id = i.id)
    order by extensions.st_distance(origin, p.position), i.created_at desc, i.id limit 5;
end;
$$;

create function public.admin_issue_triage(target_report uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  membership civic_issue.report_links%rowtype;
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  select l.* into membership from civic_issue.report_links l where l.report_id = target_report and l.ended_at is null;
  return jsonb_build_object(
    'radius', (select radius_meters from civic_issue.matching_policy where singleton),
    'membership', case when membership.id is not null then jsonb_build_object(
      'link_id', membership.id::text, 'linked_at', membership.linked_at, 'link_reason', membership.reason,
      'can_override', exists (select 1 from civic_issue.issues i where i.id = membership.issue_id
        and i.state not in ('verified','closed_unverified')),
      'can_unlink', exists (
        select 1 from civic_issue.issues i where i.id = membership.issue_id and i.anchor_report_id <> target_report
          and i.state in ('new','triaged','assigned','in_progress')
          and not exists (select 1 from civic_issue.resolution_attempts a
            where a.issue_id = i.id and a.before_report_id = target_report)
      ),
      'summary', civic_issue.priority_inputs(membership.issue_id),
      'reports', (select coalesce(jsonb_agg(l.report_id order by l.id), '[]') from civic_issue.report_links l
        where l.issue_id = membership.issue_id and l.ended_at is null)
    ) end,
    'history', (select coalesce(jsonb_agg(to_jsonb(e) order by e.id::bigint desc), '[]') from (
      select t.id::text as id, t.kind, t.reason, t.occurred_at, t.inputs, t.actor_id
      from civic_issue.triage_events t where t.issue_id = membership.issue_id or t.report_id = target_report
      order by t.id desc limit 20
    ) e)
  );
end;
$$;

create function public.admin_issue_triage_decision(
  target_report uuid, target_issue uuid, command text, reason text, value text default null
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  issue civic_issue.issues%rowtype;
  membership civic_issue.report_links%rowtype;
  event_kind text;
begin
  perform 1 from public.admin_profiles where user_id = actor for key share;
  if not found then raise insufficient_privilege; end if;
  if reason is null or char_length(btrim(reason)) not between 1 and 500 then raise invalid_parameter_value; end if;
  perform 1 from public.reports where id = target_report for update;
  if not found then raise no_data_found; end if;
  select i.* into issue from civic_issue.issues i where i.id = target_issue for update;
  if not found then raise no_data_found; end if;
  select l.* into membership from civic_issue.report_links l where l.report_id = target_report and l.ended_at is null;

  if command = 'reject' then
    if membership.id is not null then raise invalid_parameter_value; end if;
    if exists (select 1 from civic_issue.triage_events e where e.report_id = target_report
      and e.issue_id = target_issue and e.kind = 'rejected') then return; end if;
    if not exists (select 1 from public.admin_suggest_report_issues(target_report) s where s.issue_id = target_issue)
      then raise invalid_parameter_value; end if;
    event_kind := 'rejected';
  elsif command = 'unlink' then
    if membership.issue_id is distinct from target_issue or membership.id::text is distinct from value
      or issue.anchor_report_id = target_report or issue.state not in ('new','triaged','assigned','in_progress')
      or exists (select 1 from civic_issue.resolution_attempts a where a.issue_id = target_issue and a.before_report_id = target_report)
      then raise invalid_parameter_value; end if;
    update civic_issue.report_links set ended_at = clock_timestamp() where id = membership.id;
    event_kind := 'unlinked';
  elsif command = 'priority' then
    if membership.issue_id is distinct from target_issue or value is null or value not in ('low','medium','high','automatic')
      or issue.state in ('verified','closed_unverified') then raise invalid_parameter_value; end if;
    event_kind := case when value = 'automatic' then 'priority_reset' else 'priority_override' end;
  else
    raise invalid_parameter_value;
  end if;
  insert into civic_issue.triage_events (issue_id, report_id, actor_id, kind, reason, inputs)
    values (target_issue, target_report, actor, event_kind, btrim(reason),
      civic_issue.priority_inputs(target_issue, case when command = 'priority' then value end));
end;
$$;

revoke execute on function civic_issue.priority_inputs(uuid,text), civic_issue.audit_issue_membership(),
  civic_issue.audit_confirmed_severity() from public, anon, authenticated;
revoke all on function public.admin_issue_triage(uuid), public.admin_issue_triage_decision(uuid,uuid,text,text,text)
  from public, anon, authenticated;
grant execute on function public.admin_issue_triage(uuid), public.admin_issue_triage_decision(uuid,uuid,text,text,text)
  to authenticated;

commit;
