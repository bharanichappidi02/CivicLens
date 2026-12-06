begin;

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'postgis' and n.nspname = 'extensions'
  ) then
    raise exception 'CivicLens requires PostGIS in the extensions schema';
  end if;
end;
$$;

create table civic_issue.issue_points (
  issue_id uuid primary key references civic_issue.issues (id),
  position extensions.geography(Point, 4326) not null
);
create index issue_points_position_idx on civic_issue.issue_points using gist (position);
alter table civic_issue.issue_points enable row level security;
revoke all on civic_issue.issue_points from public, anon, authenticated;

create function civic_issue.project_issue_position()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  insert into civic_issue.issue_points (issue_id, position)
    select new.id, extensions.st_setsrid(extensions.st_makepoint(r.longitude, r.latitude), 4326)::extensions.geography
    from public.reports r where r.id = new.anchor_report_id and r.longitude is not null and r.latitude is not null;
  return new;
end;
$$;
revoke all on function civic_issue.project_issue_position() from public, anon, authenticated;
create trigger project_issue_position after insert on civic_issue.issues
  for each row execute function civic_issue.project_issue_position();

insert into civic_issue.issue_points (issue_id, position)
  select issue.id, extensions.st_setsrid(extensions.st_makepoint(r.longitude, r.latitude), 4326)::extensions.geography
  from civic_issue.issues issue join public.reports r on r.id = issue.anchor_report_id
  where r.longitude is not null and r.latitude is not null;

create function public.admin_suggest_report_issues(target_report uuid)
returns table (issue_id uuid, anchor_report_id uuid, distance_meters integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  origin extensions.geography;
  origin_category public.report_category;
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  select extensions.st_setsrid(extensions.st_makepoint(r.longitude, r.latitude), 4326)::extensions.geography, r.category
    into origin, origin_category from public.reports r
    where r.id = target_report and r.longitude is not null and r.latitude is not null;
  if not found then return; end if;

  return query
    select issue.id, issue.anchor_report_id,
      round(extensions.st_distance(origin, point.position))::integer
    from civic_issue.issue_points point join civic_issue.issues issue on issue.id = point.issue_id
    where issue.anchor_report_id <> target_report and issue.category = origin_category
      and issue.state not in ('verified', 'closed_unverified')
      and extensions.st_dwithin(point.position, origin, 250)
    order by extensions.st_distance(origin, point.position), issue.created_at desc, issue.id
    limit 5;
end;
$$;

revoke all on function public.admin_suggest_report_issues(uuid) from public, anon, authenticated;
grant execute on function public.admin_suggest_report_issues(uuid) to authenticated;

commit;
