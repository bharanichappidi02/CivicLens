begin;

create table civic_issue.resolution_location_policy (
  singleton boolean primary key default true check (singleton),
  radius_meters integer not null check (radius_meters between 1 and 10000),
  max_accuracy_meters integer not null check (max_accuracy_meters between 1 and radius_meters)
);
-- Application defaults, not municipal standards.
insert into civic_issue.resolution_location_policy values (true, 100, 30);

create table civic_issue.resolution_location_checks (
  attempt_id uuid primary key references civic_issue.resolution_attempts(id),
  checked_at timestamptz not null default clock_timestamp(),
  method text not null check (method in ('gps', 'manual')),
  radius_meters integer not null,
  max_accuracy_meters integer not null,
  distance_meters double precision,
  accuracy_meters double precision,
  exception_reason text,
  check (
    (method = 'gps' and exception_reason is null and distance_meters >= 0 and accuracy_meters > 0
      and accuracy_meters <= max_accuracy_meters and distance_meters + accuracy_meters <= radius_meters
      and distance_meters is not null and accuracy_meters is not null)
    or (method = 'manual' and distance_meters is null and accuracy_meters is null
      and exception_reason is not null and char_length(btrim(exception_reason)) between 1 and 2000)
  )
);
alter table civic_issue.resolution_location_policy enable row level security;
alter table civic_issue.resolution_location_checks enable row level security;
revoke all on civic_issue.resolution_location_policy, civic_issue.resolution_location_checks from public, anon, authenticated;

create function civic_issue.guard_resolution_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'resolution_attempts' then
    if old.verdict is null and new.verdict is not null
      and (to_jsonb(old) - array['verdict','review_note','reviewed_by','reviewed_at'])
        = (to_jsonb(new) - array['verdict','review_note','reviewed_by','reviewed_at'])
      and (new.verdict = 'rejected' or exists (
        select 1 from civic_issue.resolution_location_checks c where c.attempt_id = old.id
      )) then return new; end if;
  end if;
  raise exception 'Resolution audit history cannot be changed or verified without a location check' using errcode = '22023';
end;
$$;
revoke all on function civic_issue.guard_resolution_history() from public, anon, authenticated;
create trigger protect_resolution_attempt before update or delete on civic_issue.resolution_attempts
for each row execute function civic_issue.guard_resolution_history();
create trigger protect_resolution_location before update or delete on civic_issue.resolution_location_checks
for each row execute function civic_issue.guard_resolution_history();

create function civic_issue.guard_issue_close() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.state = new.state then return new; end if;
  end if;
  if new.state in ('verified', 'closed_unverified') and (
    new.state <> 'verified' or not exists (
      select 1 from civic_issue.resolution_attempts a
      join civic_issue.resolution_location_checks c on c.attempt_id = a.id
      where a.issue_id = new.id and a.verdict = 'verified'
        and exists (select 1 from storage.objects o where o.bucket_id = 'report-images' and o.name = a.before_path)
        and exists (select 1 from storage.objects o where o.bucket_id = 'resolution-evidence' and o.name = a.after_path)
    )
  ) then raise exception 'Closing requires independently verified resolution evidence' using errcode = '22023'; end if;
  return new;
end;
$$;
revoke all on function civic_issue.guard_issue_close() from public, anon, authenticated;
create trigger require_evidence_to_close before insert or update of state on civic_issue.issues
for each row execute function civic_issue.guard_issue_close();

revoke all on function public.admin_submit_issue_resolution(uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
create function public.admin_submit_issue_resolution(
  target_issue uuid, attempt uuid, source_report uuid, repair_details text, before_digest text, after_digest text,
  gps_consent boolean, latitude double precision, longitude double precision, accuracy_meters double precision,
  manual_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  policy civic_issue.resolution_location_policy%rowtype;
  origin extensions.geography;
  distance double precision;
  method text;
begin
  perform public.admin_submit_issue_resolution(target_issue, attempt, source_report, repair_details, before_digest, after_digest);
  if exists (select 1 from civic_issue.resolution_location_checks c where c.attempt_id = attempt) then return; end if;
  if exists (select 1 from civic_issue.resolution_attempts a where a.id = attempt and a.verdict is not null) then
    raise invalid_parameter_value;
  end if;
  select * into strict policy from civic_issue.resolution_location_policy where singleton;
  if gps_consent is true and manual_reason is null then
    if latitude is null or latitude not between -90 and 90 or longitude is null or longitude not between -180 and 180 then
      raise exception 'Invalid resolution coordinates' using errcode = '22023';
    end if;
    if accuracy_meters is null or accuracy_meters <= 0 or accuracy_meters > policy.max_accuracy_meters then
      raise exception 'Resolution GPS accuracy is insufficient' using errcode = '22023';
    end if;
    select p.position into origin from civic_issue.issue_points p where p.issue_id = target_issue;
    if origin is null then
      raise exception 'Original issue coordinates are unavailable' using errcode = '22023';
    end if;
    distance := extensions.st_distance(origin,
      extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography);
    if distance + accuracy_meters > policy.radius_meters then
      raise exception 'Resolution GPS is outside the permitted radius' using errcode = '22023';
    end if;
    method := 'gps';
  elsif gps_consent is false and latitude is null and longitude is null and accuracy_meters is null
    and char_length(btrim(manual_reason)) between 1 and 2000 then
    method := 'manual';
  else
    raise exception 'Consented GPS or a manual verification reason is required' using errcode = '22023';
  end if;
  insert into civic_issue.resolution_location_checks (
    attempt_id, method, radius_meters, max_accuracy_meters, distance_meters, accuracy_meters, exception_reason
  ) values (
    attempt, method, policy.radius_meters, policy.max_accuracy_meters, distance, accuracy_meters, btrim(manual_reason)
  );
end;
$$;
revoke all on function public.admin_submit_issue_resolution(uuid, uuid, uuid, text, text, text, boolean, double precision, double precision, double precision, text) from public, anon, authenticated;
grant execute on function public.admin_submit_issue_resolution(uuid, uuid, uuid, text, text, text, boolean, double precision, double precision, double precision, text) to authenticated;

drop function public.admin_get_issue_resolutions(uuid);
create function public.admin_get_issue_resolutions(target_issue uuid)
returns table (
  id uuid, before_path text, after_path text, details text, submitted_at timestamptz,
  verdict text, review_note text, reviewed_at timestamptz, can_review boolean,
  location_method text, distance_meters double precision, accuracy_meters double precision,
  radius_meters integer, exception_reason text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  return query select a.id, a.before_path, a.after_path, a.details, a.submitted_at,
    a.verdict, a.review_note, a.reviewed_at, a.verdict is null and a.submitted_by <> auth.uid(),
    c.method, c.distance_meters, c.accuracy_meters, c.radius_meters, c.exception_reason
  from civic_issue.resolution_attempts a left join civic_issue.resolution_location_checks c on c.attempt_id = a.id
  where a.issue_id = target_issue order by a.submitted_at desc, a.id limit 20;
end;
$$;
revoke all on function public.admin_get_issue_resolutions(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_issue_resolutions(uuid) to authenticated;

commit;
