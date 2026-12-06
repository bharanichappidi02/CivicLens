begin;

create table civic_issue.ward_boundary_sets (
  id uuid primary key default gen_random_uuid(),
  source_url text not null check (source_url like 'https://%'),
  artifact_sha256 text not null unique check (artifact_sha256 ~ '^[0-9a-f]{64}$'),
  license_reference text not null check (btrim(license_reference) <> ''),
  effective_date date not null,
  approved_at timestamptz,
  active boolean not null default false,
  check (not active or approved_at is not null)
);
-- The initial deployment serves one boundary jurisdiction.
create unique index ward_boundary_one_active_set on civic_issue.ward_boundary_sets (active) where active;

create table civic_issue.wards (
  id uuid primary key default gen_random_uuid(),
  boundary_set_id uuid not null references civic_issue.ward_boundary_sets (id),
  corporation_code text not null check (btrim(corporation_code) <> ''),
  ward_number text not null check (btrim(ward_number) <> ''),
  name text not null check (btrim(name) <> ''),
  boundary extensions.geometry(MultiPolygon, 4326) not null,
  routing_verified_at timestamptz,
  unique (boundary_set_id, corporation_code, ward_number),
  unique (boundary_set_id, id),
  check (not extensions.st_isempty(boundary) and extensions.st_isvalid(boundary)),
  check (extensions.st_covers(extensions.st_makeenvelope(-180, -90, 180, 90, 4326), boundary))
);
create index ward_boundary_geometry_idx on civic_issue.wards using gist (boundary);

create function civic_issue.import_ward_features(target_set uuid, collection jsonb)
returns integer
language plpgsql set search_path = ''
as $$
declare
  inserted integer;
begin
  perform 1 from civic_issue.ward_boundary_sets b where b.id = target_set and b.approved_at is null for update;
  if not found then raise exception 'Ward import requires a draft boundary set'; end if;
  if collection->>'type' is distinct from 'FeatureCollection'
    or jsonb_typeof(collection->'features') is distinct from 'array' then
    raise exception 'Expected a GeoJSON FeatureCollection';
  end if;
  if jsonb_array_length(collection->'features') not between 1 and 2000
    or octet_length(collection::text) > 50000000 then
    raise exception 'Ward GeoJSON exceeds import limits';
  end if;
  if exists (select 1 from jsonb_array_elements(collection->'features') feature
    where feature->>'type' is distinct from 'Feature'
      or coalesce(feature->'geometry'->>'type', '') not in ('Polygon', 'MultiPolygon')
      or feature->'geometry' ? 'crs' or feature ? 'crs' or collection ? 'crs') then
    raise exception 'Expected WGS84 Polygon or MultiPolygon features';
  end if;

  insert into civic_issue.wards (boundary_set_id, corporation_code, ward_number, name, boundary)
  select target_set, nullif(btrim(feature->'properties'->>'corporation_code'), ''),
    nullif(btrim(feature->'properties'->>'ward_number'), ''), nullif(btrim(feature->'properties'->>'name'), ''),
    extensions.st_multi(extensions.st_geomfromgeojson(feature->'geometry'))
  from jsonb_array_elements(collection->'features') feature;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;
revoke all on function civic_issue.import_ward_features(uuid, jsonb) from public, anon, authenticated;

create table civic_issue.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  active boolean not null default false,
  verified_at timestamptz
);

create table civic_issue.routing_rules (
  id uuid primary key default gen_random_uuid(),
  boundary_set_id uuid not null references civic_issue.ward_boundary_sets (id),
  category public.report_category not null,
  department_id uuid not null references civic_issue.departments (id),
  ward_id uuid,
  corporation_code text check (btrim(corporation_code) <> ''),
  priority integer not null default 0,
  approved_at timestamptz,
  retired_at timestamptz,
  foreign key (boundary_set_id, ward_id) references civic_issue.wards (boundary_set_id, id),
  check (ward_id is null or corporation_code is null)
);
create index routing_rule_eligibility on civic_issue.routing_rules (boundary_set_id, category)
  where approved_at is not null and retired_at is null;

create table civic_issue.issue_routing (
  id bigint generated always as identity primary key,
  issue_id uuid not null references civic_issue.issues (id),
  boundary_set_id uuid references civic_issue.ward_boundary_sets (id),
  ward_id uuid references civic_issue.wards (id),
  department_id uuid references civic_issue.departments (id),
  rule_id uuid references civic_issue.routing_rules (id),
  decision text not null check (decision in (
    'assigned', 'unlocated', 'boundaries_unavailable', 'outside_coverage', 'ambiguous_ward',
    'ward_unverified', 'rule_missing', 'rule_conflict', 'department_unverified'
  )),
  actor_id uuid references auth.users (id) on delete set null,
  evaluated_at timestamptz not null default now(),
  check ((decision = 'assigned') = (department_id is not null and rule_id is not null))
);
create index issue_routing_history_idx on civic_issue.issue_routing (issue_id, id desc);

alter table civic_issue.ward_boundary_sets enable row level security;
alter table civic_issue.wards enable row level security;
alter table civic_issue.departments enable row level security;
alter table civic_issue.routing_rules enable row level security;
alter table civic_issue.issue_routing enable row level security;
revoke all on all tables in schema civic_issue from public, anon, authenticated;

create function civic_issue.evaluate_routing(target uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  anchor extensions.geometry;
  issue_category public.report_category;
  boundary_set uuid;
  ward_matches uuid[];
  selected_ward civic_issue.wards%rowtype;
  rule_matches uuid[];
  selected_rule civic_issue.routing_rules%rowtype;
  result text;
begin
  select i.category, p.position::extensions.geometry
    into strict issue_category, anchor
    from civic_issue.issues i left join civic_issue.issue_points p on p.issue_id = i.id
    where i.id = target for update of i;

  <<evaluate>>
  begin
    result := 'unlocated';
    if anchor is null then exit evaluate; end if;

    select b.id into boundary_set from civic_issue.ward_boundary_sets b
      where b.active and b.approved_at <= now() and b.effective_date <= (now() at time zone 'Asia/Kolkata')::date;
    result := 'boundaries_unavailable';
    if boundary_set is null then exit evaluate; end if;

    select array_agg(w.id) into ward_matches from civic_issue.wards w
      where w.boundary_set_id = boundary_set and extensions.st_covers(w.boundary, anchor);
    result := 'outside_coverage';
    if ward_matches is null then exit evaluate; end if;
    result := 'ambiguous_ward';
    if cardinality(ward_matches) <> 1 then exit evaluate; end if;
    select w.* into selected_ward from civic_issue.wards w where w.id = ward_matches[1];
    if not extensions.st_contains(selected_ward.boundary, anchor) then
      selected_ward.id := null;
      exit evaluate;
    end if;
    result := 'ward_unverified';
    if selected_ward.routing_verified_at is null or selected_ward.routing_verified_at > now() then exit evaluate; end if;

    select array_agg(candidate.id) into rule_matches from (
      select rule.id from civic_issue.routing_rules rule
      where rule.boundary_set_id = boundary_set and rule.category = issue_category
        and rule.approved_at <= now() and (rule.retired_at is null or rule.retired_at > now())
        and (rule.ward_id = selected_ward.id or (rule.ward_id is null
          and (rule.corporation_code is null or rule.corporation_code = selected_ward.corporation_code)))
      order by (rule.ward_id is not null) desc, (rule.corporation_code is not null) desc, rule.priority desc
      fetch first row with ties
    ) candidate;
    result := 'rule_missing';
    if rule_matches is null then exit evaluate; end if;
    result := 'rule_conflict';
    if cardinality(rule_matches) <> 1 then exit evaluate; end if;
    select rule.* into selected_rule from civic_issue.routing_rules rule where rule.id = rule_matches[1];
    result := 'department_unverified';
    if not exists (select 1 from civic_issue.departments d
      where d.id = selected_rule.department_id and d.active and d.verified_at <= now()) then exit evaluate; end if;
    result := 'assigned';
  end evaluate;

  insert into civic_issue.issue_routing (issue_id, boundary_set_id, ward_id, department_id, rule_id, decision, actor_id)
    values (target, boundary_set, selected_ward.id,
      case when result = 'assigned' then selected_rule.department_id end,
      case when result = 'assigned' then selected_rule.id end, result, auth.uid());
end;
$$;

create function civic_issue.route_new_issue()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform civic_issue.evaluate_routing(new.id);
  return new;
end;
$$;

-- AFTER triggers of the same kind execute alphabetically. Route after projecting the point.
create trigger route_new_issue after insert on civic_issue.issues
  for each row execute function civic_issue.route_new_issue();

create function public.admin_get_issue_routing(target_issue uuid)
returns table (decision text, ward_name text, ward_number text, corporation_code text, department_name text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  return query
    select r.decision, w.name, w.ward_number, w.corporation_code, d.name
    from civic_issue.issue_routing r left join civic_issue.wards w on w.id = r.ward_id
    left join civic_issue.departments d on d.id = r.department_id
    where r.issue_id = target_issue order by r.id desc limit 1;
end;
$$;

create function public.admin_review_issue_routing(target_issue uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.admin_profiles where user_id = auth.uid() for key share;
  if not found then raise insufficient_privilege; end if;
  perform 1 from civic_issue.issues where id = target_issue
    and state in ('new', 'triaged', 'assigned') for update;
  if not found then raise exception 'Issue is unavailable for routing review' using errcode = '22023'; end if;
  perform civic_issue.evaluate_routing(target_issue);
end;
$$;

revoke all on function civic_issue.evaluate_routing(uuid) from public, anon, authenticated;
revoke all on function civic_issue.route_new_issue() from public, anon, authenticated;
revoke all on function public.admin_get_issue_routing(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_issue_routing(uuid) to authenticated;
revoke all on function public.admin_review_issue_routing(uuid) from public, anon, authenticated;
grant execute on function public.admin_review_issue_routing(uuid) to authenticated;

commit;
