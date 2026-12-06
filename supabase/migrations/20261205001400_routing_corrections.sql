begin;

alter table civic_issue.ward_boundary_sets
  add column published_on date,
  add column coverage_description text,
  add column demonstration boolean not null default false,
  add constraint demo_boundaries_not_publishable check (not demonstration or public_reuse_approved_at is null);

create function civic_issue.inspect_ward_boundaries(target_set uuid)
returns table (ward_count bigint, overlapping_pairs bigint, extent text)
language sql stable set search_path = ''
as $$
  select count(*), (
    select count(*) from civic_issue.wards a join civic_issue.wards b
      on a.boundary_set_id = b.boundary_set_id and a.id < b.id
      and a.boundary operator(extensions.&&) b.boundary
      and extensions.st_relate(a.boundary, b.boundary, '2********')
    where a.boundary_set_id = target_set
  ), extensions.st_extent(w.boundary)::text
  from civic_issue.wards w where w.boundary_set_id = target_set;
$$;

create function civic_issue.approve_ward_boundaries(
  target_set uuid, expected_count integer, west double precision, south double precision,
  east double precision, north double precision
) returns void language plpgsql set search_path = ''
as $$
declare
  boundary_set civic_issue.ward_boundary_sets%rowtype;
  audit record;
begin
  select b.* into boundary_set from civic_issue.ward_boundary_sets b where b.id = target_set for update;
  if not found or boundary_set.approved_at is not null or boundary_set.published_on is null
    or boundary_set.published_on > (now() at time zone 'Asia/Kolkata')::date
    or coalesce(btrim(boundary_set.coverage_description), '') = '' then
    raise exception 'Draft boundaries need a source publication date and coverage description';
  end if;
  if (expected_count between 1 and 2000 and west >= -180 and east <= 180 and west < east
    and south >= -90 and north <= 90 and south < north) is distinct from true then
    raise invalid_parameter_value;
  end if;
  select * into audit from civic_issue.inspect_ward_boundaries(target_set);
  if audit.ward_count <> expected_count or audit.overlapping_pairs <> 0 or exists (
    select 1 from civic_issue.wards w where w.boundary_set_id = target_set
      and not extensions.st_covers(extensions.st_makeenvelope(west,south,east,north,4326),w.boundary)
  ) then
    raise exception 'Ward count, topology, or expected geographic extent failed validation';
  end if;
  update civic_issue.ward_boundary_sets set approved_at = clock_timestamp() where id = target_set;
end;
$$;

alter table civic_issue.issue_routing add column correction_reason text,
  add column replaces_routing_id bigint references civic_issue.issue_routing (id),
  add constraint routing_correction_audited check (
    (correction_reason is null and replaces_routing_id is null)
    or (correction_reason is not null and char_length(btrim(correction_reason)) between 1 and 500
      and replaces_routing_id is not null and decision = 'assigned')
  );

create function public.admin_issue_routing_details(target_issue uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  issue civic_issue.issues%rowtype;
  boundary_set uuid;
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  select i.* into issue from civic_issue.issues i where i.id = target_issue;
  if not found then return null; end if;
  select b.id into boundary_set from civic_issue.ward_boundary_sets b
    where b.active and b.approved_at <= now() and b.effective_date <= (now() at time zone 'Asia/Kolkata')::date;
  return jsonb_build_object(
    'can_correct', issue.state in ('new','triaged','assigned','in_progress'),
    'wards', (select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'label',w.corporation_code || ' · ' || w.ward_number || ' · ' || w.name)
      order by w.corporation_code,w.ward_number), '[]') from civic_issue.wards w
      where w.boundary_set_id = boundary_set and w.routing_verified_at <= now()),
    'departments', (select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'label',d.name,'ward_id',candidate.ward_id)
      order by d.name,candidate.ward_id), '[]') from (
        select distinct w.id as ward_id, rr.department_id from civic_issue.wards w
        join civic_issue.routing_rules rr on rr.boundary_set_id = w.boundary_set_id
          and (rr.ward_id is null or rr.ward_id = w.id)
          and (rr.corporation_code is null or rr.corporation_code = w.corporation_code)
        where w.boundary_set_id = boundary_set and w.routing_verified_at <= now() and rr.category = issue.category
          and rr.approved_at <= now() and (rr.retired_at is null or rr.retired_at > now())
      ) candidate join civic_issue.departments d on d.id = candidate.department_id
      where d.active and d.verified_at <= now()),
    'history', (select coalesce(jsonb_agg(to_jsonb(recent) order by recent.id::bigint desc),'[]') from (
      select r.id::text as id, r.evaluated_at as at, r.correction_reason as reason, r.actor_id,
        r.decision, w.name as ward, d.name as department, coalesce(b.demonstration,false) as demonstration
      from civic_issue.issue_routing r
      left join civic_issue.ward_boundary_sets b on b.id = r.boundary_set_id
      left join civic_issue.wards w on w.id = r.ward_id
      left join civic_issue.departments d on d.id = r.department_id
      where r.issue_id = target_issue order by r.id desc limit 20
    ) recent)
  );
end;
$$;

create function public.admin_correct_issue_routing(
  target_issue uuid, expected_routing text, target_ward uuid, target_department uuid, reason text
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  issue civic_issue.issues%rowtype;
  previous bigint;
  selection record;
begin
  perform 1 from public.admin_profiles where user_id = auth.uid() for key share;
  if not found then raise insufficient_privilege; end if;
  if reason is null or char_length(btrim(reason)) not between 1 and 500 then raise invalid_parameter_value; end if;
  select i.* into issue from civic_issue.issues i where i.id = target_issue for update;
  if not found or issue.state not in ('new','triaged','assigned','in_progress') then raise invalid_parameter_value; end if;
  select r.id into previous from civic_issue.issue_routing r where r.issue_id = issue.id order by r.id desc limit 1;
  if previous is null or previous::text is distinct from expected_routing then
    raise exception 'Routing changed; reload before correcting it' using errcode = '40001';
  end if;
  select w.boundary_set_id, rr.id as rule_id into selection
  from civic_issue.wards w join civic_issue.ward_boundary_sets b on b.id = w.boundary_set_id
  join civic_issue.routing_rules rr on rr.boundary_set_id = w.boundary_set_id
  join civic_issue.departments d on d.id = rr.department_id
  where w.id = target_ward and d.id = target_department and rr.category = issue.category
    and b.active and b.approved_at <= now() and b.effective_date <= (now() at time zone 'Asia/Kolkata')::date
    and w.routing_verified_at <= now() and d.active and d.verified_at <= now()
    and (rr.ward_id is null or rr.ward_id = w.id)
    and (rr.corporation_code is null or rr.corporation_code = w.corporation_code)
    and rr.approved_at <= now() and (rr.retired_at is null or rr.retired_at > now())
  order by (rr.ward_id is not null) desc, (rr.corporation_code is not null) desc, rr.priority desc, rr.id limit 1
  for share of w,b,rr,d;
  if not found then raise exception 'Select a verified ward and an approved department for this category' using errcode = '22023'; end if;

  insert into civic_issue.issue_routing
    (issue_id,boundary_set_id,ward_id,department_id,rule_id,decision,actor_id,correction_reason,replaces_routing_id)
    values (issue.id,selection.boundary_set_id,target_ward,target_department,selection.rule_id,'assigned',auth.uid(),btrim(reason),previous);
end;
$$;

revoke all on function civic_issue.inspect_ward_boundaries(uuid),
  civic_issue.approve_ward_boundaries(uuid,integer,double precision,double precision,double precision,double precision),
  public.admin_issue_routing_details(uuid), public.admin_correct_issue_routing(uuid,text,uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function public.admin_issue_routing_details(uuid),
  public.admin_correct_issue_routing(uuid,text,uuid,uuid,text) to authenticated;

commit;
