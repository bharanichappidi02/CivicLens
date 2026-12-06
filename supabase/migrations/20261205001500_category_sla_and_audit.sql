begin;

alter table civic_issue.sla_policies add column start_on_acknowledgement boolean not null default false;
alter table civic_issue.sla_cycles add column start_on_acknowledgement boolean not null default false;

create table civic_issue.sla_category_targets (
  policy_id bigint not null references civic_issue.sla_policies (id),
  category public.report_category not null,
  severity public.report_severity not null,
  acknowledgement_hours integer not null check (acknowledgement_hours between 1 and 8760),
  assignment_hours integer not null check (assignment_hours between acknowledgement_hours and 8760),
  resolution_hours integer not null check (resolution_hours between assignment_hours and 8760),
  primary key (policy_id, category, severity)
);

create table civic_issue.sla_audit (
  id bigint generated always as identity primary key,
  issue_id uuid,
  source text not null,
  operation text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  previous jsonb,
  current_value jsonb
);
create index sla_audit_issue_history on civic_issue.sla_audit (issue_id, id desc);
alter table civic_issue.sla_audit enable row level security;
alter table civic_issue.sla_category_targets enable row level security;
revoke all on civic_issue.sla_audit, civic_issue.sla_category_targets from public, anon, authenticated;

create function civic_issue.append_sla_audit()
returns trigger language plpgsql set search_path = ''
as $$
declare
  before_value jsonb;
  after_value jsonb;
  target_issue uuid;
  related_id bigint;
begin
  if tg_op <> 'INSERT' then before_value := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then after_value := to_jsonb(new); end if;
  -- Queue polling timestamps are operational bookkeeping, not SLA decisions.
  before_value := before_value - 'next_check_at';
  after_value := after_value - 'next_check_at';
  if before_value is not distinct from after_value then return null; end if;
  if tg_table_name = 'sla_cycles' then
    target_issue := (coalesce(after_value,before_value)->>'issue_id')::uuid;
  elsif tg_table_name = 'sla_milestones' then
    related_id := (coalesce(after_value,before_value)->>'cycle_id')::bigint;
    select c.issue_id into target_issue from civic_issue.sla_cycles c where c.id = related_id;
  elsif tg_table_name in ('sla_escalations','sla_drafts') then
    if tg_table_name = 'sla_escalations' then
      related_id := (coalesce(after_value,before_value)->>'milestone_id')::bigint;
    else
      select e.milestone_id into related_id from civic_issue.sla_escalations e
        where e.id = (coalesce(after_value,before_value)->>'escalation_id')::bigint;
    end if;
    select c.issue_id into target_issue from civic_issue.sla_milestones m
      join civic_issue.sla_cycles c on c.id = m.cycle_id where m.id = related_id;
  end if;
  insert into civic_issue.sla_audit (issue_id,source,operation,actor_id,previous,current_value)
    values (target_issue,tg_table_name,tg_op,auth.uid(),before_value,after_value);
  return null;
end;
$$;

create function civic_issue.protect_sla_history()
returns trigger language plpgsql set search_path = ''
as $$ begin raise exception 'SLA history is append-only' using errcode = '55000'; end; $$;

create trigger protect_sla_audit before update or delete or truncate on civic_issue.sla_audit
  for each statement execute function civic_issue.protect_sla_history();
create trigger protect_sla_escalations before update or delete or truncate on civic_issue.sla_escalations
  for each statement execute function civic_issue.protect_sla_history();

do $$
declare name text;
begin
  foreach name in array array['sla_policies','sla_targets','sla_category_targets','sla_cycles','sla_milestones','sla_escalations','sla_drafts'] loop
    execute format('create trigger append_sla_audit after insert or update or delete on civic_issue.%I
      for each row execute function civic_issue.append_sla_audit()',name);
  end loop;
end;
$$;

create or replace function civic_issue.start_sla(target uuid, effective_time timestamptz)
returns bigint language plpgsql set search_path = ''
as $$
declare
  policy civic_issue.sla_policies%rowtype;
  issue_category public.report_category;
  snapshot jsonb;
  cycle bigint;
  triage_due timestamptz;
begin
  select i.category into issue_category from civic_issue.issues i
    where i.id = target and i.state not in ('verified','closed_unverified') for update;
  if not found then return null; end if;
  select c.id into cycle from civic_issue.sla_cycles c where c.issue_id=target and c.closed_at is null;
  if found then return cycle; end if;

  select p.* into policy from civic_issue.sla_policies p
    where p.effective_at <= effective_time order by p.effective_at desc limit 1;
  if not found then return null; end if;
  select jsonb_object_agg(t.severity, jsonb_build_object(
    'acknowledgement', coalesce(s.acknowledgement_hours,t.acknowledgement_hours),
    'assignment', coalesce(s.assignment_hours,t.assignment_hours),
    'verification', coalesce(s.resolution_hours,t.resolution_hours),
    'scope', case when s.category is null then 'severity' else 'category' end
  )) into snapshot from civic_issue.sla_targets t
    left join civic_issue.sla_category_targets s on s.policy_id=t.policy_id and s.severity=t.severity and s.category=issue_category
    where t.policy_id=policy.id having count(*)=3;
  if snapshot is null then return null; end if;

  insert into civic_issue.sla_cycles
    (issue_id,policy_id,opened_at,opened_by,targets_snapshot,follow_up_hours,start_on_acknowledgement)
    values (target,policy.id,effective_time,auth.uid(),snapshot,policy.follow_up_hours,policy.start_on_acknowledgement)
    returning id into cycle;
  triage_due := effective_time + make_interval(hours => policy.triage_hours);
  insert into civic_issue.sla_milestones (cycle_id,kind,due_at,follow_up_at,next_check_at)
    values (cycle,'triage',triage_due,triage_due+make_interval(hours => policy.follow_up_hours),triage_due);
  return cycle;
end;
$$;

create or replace function civic_issue.record_sla_progress(
  target uuid, effective_time timestamptz, confirmed_severity public.report_severity, assignment_confirmed boolean
) returns void language plpgsql set search_path = ''
as $$
declare
  cycle civic_issue.sla_cycles%rowtype;
  completed bigint;
begin
  perform 1 from civic_issue.issues where id=target for update;
  update civic_issue.sla_cycles c set
    severity=coalesce(c.severity,confirmed_severity),
    acknowledged_at=coalesce(c.acknowledged_at,case when confirmed_severity is not null then effective_time end),
    acknowledged_by=coalesce(c.acknowledged_by,case when c.acknowledged_at is null and confirmed_severity is not null then auth.uid() end),
    assigned_at=coalesce(c.assigned_at,case when assignment_confirmed then effective_time end)
  where c.issue_id=target and c.closed_at is null returning c.* into cycle;
  if not found then return; end if;

  update civic_issue.sla_milestones m set attained_at=cycle.acknowledged_at
    where m.cycle_id=cycle.id and m.kind='triage' and m.attained_at is null and cycle.acknowledged_at is not null
    returning m.id into completed;
  if found then perform civic_issue.evaluate_sla_milestone(completed,effective_time); end if;

  if cycle.eligible_at is null and cycle.acknowledged_at is not null
    and (assignment_confirmed or cycle.start_on_acknowledgement) then
    update civic_issue.sla_cycles set eligible_at=effective_time where id=cycle.id;
    insert into civic_issue.sla_milestones (cycle_id,kind,due_at,follow_up_at,attained_at,next_check_at)
    select cycle.id,entry.key,deadline.at,deadline.at+make_interval(hours => cycle.follow_up_hours),
      case entry.key when 'acknowledgement' then cycle.acknowledged_at when 'assignment' then cycle.assigned_at end,
      case when entry.key='verification' or (entry.key='assignment' and cycle.assigned_at is null) then deadline.at end
    from jsonb_each_text(cycle.targets_snapshot->(cycle.severity::text)) entry
    cross join lateral (
      select effective_time+make_interval(hours => case when entry.key in ('acknowledgement','assignment','verification') then entry.value::integer end) as at
    ) deadline
    where entry.key in ('acknowledgement','assignment','verification');
  elsif cycle.eligible_at is not null and assignment_confirmed then
    update civic_issue.sla_milestones m set attained_at=cycle.assigned_at
      where m.cycle_id=cycle.id and m.kind='assignment' and m.attained_at is null returning m.id into completed;
    if found then perform civic_issue.evaluate_sla_milestone(completed,effective_time); end if;
  end if;
end;
$$;

create function public.admin_sla_timeline(target_issue uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  return jsonb_build_object('as_of', now(),
    'milestones', (select coalesce(jsonb_agg(jsonb_build_object(
      'kind',m.kind,'started_at',case when m.kind='triage' then c.opened_at else c.eligible_at end,
      'due_at',m.due_at,'attained_at',m.attained_at,'closed_at',c.closed_at,'policy',p.version,
      'breach_at', e.breach_at,'level',e.level,
      'state', case when m.attained_at <= m.due_at then 'completed_on_time'
        when m.attained_at is not null then 'completed_late'
        when c.closed_at is not null and e.breach_at is null then 'closed'
        when e.breach_at is not null then 'breached' when m.due_at < now() then 'overdue' else 'pending' end
    ) order by c.id desc,m.due_at),'[]') from civic_issue.sla_milestones m
      join civic_issue.sla_cycles c on c.id=m.cycle_id join civic_issue.sla_policies p on p.id=c.policy_id
      left join lateral (select min(x.threshold_at) as breach_at,max(x.level) as level
        from civic_issue.sla_escalations x where x.milestone_id=m.id) e on true
      where c.issue_id=target_issue and c.id=(select max(last_cycle.id) from civic_issue.sla_cycles last_cycle
        where last_cycle.issue_id=target_issue)),
    'audit', (select coalesce(jsonb_agg(to_jsonb(a) order by a.id::bigint desc),'[]') from (
      select id::text,source,lower(operation) as operation,recorded_at
      from civic_issue.sla_audit where issue_id=target_issue order by sla_audit.id desc limit 20
    ) a),
    'follow_up', (select case when exists (
      select 1 from civic_issue.sla_escalations e where e.milestone_id=m.id
    ) then format('DRAFT — RTI-style follow-up for internal review. No official submission or legal notice. CivicLens issue %s (%s). Milestone: %s. Internal deadline: %s UTC. Please confirm the responsible team, action taken, and expected completion date.', 
      target_issue,i.category,m.kind,to_char(m.due_at at time zone 'UTC','YYYY-MM-DD HH24:MI:SS')) end
      from civic_issue.sla_milestones m join civic_issue.sla_cycles c on c.id=m.cycle_id
      join civic_issue.issues i on i.id=c.issue_id
      where c.issue_id=target_issue and exists (select 1 from civic_issue.sla_escalations e where e.milestone_id=m.id)
      order by c.id desc,m.due_at desc,m.id desc limit 1)
  );
end;
$$;

revoke execute on function civic_issue.append_sla_audit(), civic_issue.protect_sla_history() from public,anon,authenticated;
revoke all on function public.admin_sla_timeline(uuid) from public,anon,authenticated;
grant execute on function public.admin_sla_timeline(uuid) to authenticated;

commit;
