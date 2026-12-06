begin;

create table civic_issue.ward_releases (
  month_start date primary key check (extract(day from month_start) = 1),
  boundary_version text not null check (boundary_version ~ '^[0-9a-f]{64}$'),
  boundary_source text not null check (boundary_source like 'https://%'),
  attribution text not null check (btrim(attribution) <> ''),
  generated_at timestamptz not null default clock_timestamp(),
  published_at timestamptz,
  withdrawn_at timestamptz,
  check (published_at is null or published_at >= generated_at),
  check (withdrawn_at is null or (published_at is not null and withdrawn_at >= published_at))
);

create table civic_issue.ward_release_rows (
  month_start date not null references civic_issue.ward_releases (month_start),
  corporation_code text not null,
  ward_number text not null,
  ward_name text not null,
  coverage text not null check (coverage in ('covered', 'unavailable')),
  issue_volume text check (issue_volume in ('zero', 'suppressed', '5–9', '10–19', '20–49', '50+')),
  verification_rate text check (verification_rate in ('0–24%', '25–49%', '50–74%', '75–100%')),
  sla_rate text check (sla_rate in ('0–24%', '25–49%', '50–74%', '75–100%')),
  sla_volume text check (sla_volume in ('5–9', '10–19', '20–49', '50+')),
  boundary jsonb not null check (boundary->>'type' = 'MultiPolygon' and jsonb_typeof(boundary->'coordinates') = 'array'),
  primary key (month_start, corporation_code, ward_number),
  check ((coverage = 'covered') = (issue_volume is not null)),
  check (issue_volume in ('5–9', '10–19', '20–49', '50+') or verification_rate is null),
  check ((sla_rate is null) = (sla_volume is null)),
  check (coverage = 'covered' or sla_rate is null)
);

alter table civic_issue.ward_releases enable row level security;
alter table civic_issue.ward_release_rows enable row level security;
revoke all on civic_issue.ward_releases, civic_issue.ward_release_rows from public, anon, authenticated;

create function civic_issue.guard_ward_release()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.published_at is not null then
    if tg_op = 'DELETE' then raise exception 'Published ward releases are retained'; end if;
    if old.withdrawn_at is not null or new.withdrawn_at is null
      or (to_jsonb(new) - 'withdrawn_at') <> (to_jsonb(old) - 'withdrawn_at') then
      raise exception 'A published ward release can only be withdrawn';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger guard_ward_release before update or delete on civic_issue.ward_releases
  for each row execute function civic_issue.guard_ward_release();

create function civic_issue.guard_ward_release_rows()
returns trigger language plpgsql set search_path = ''
as $$
declare
  published timestamptz;
begin
  if tg_op <> 'INSERT' then
    select r.published_at into published from civic_issue.ward_releases r where r.month_start = old.month_start for update;
    if published is not null then raise exception 'Published ward rows are immutable'; end if;
  end if;
  if tg_op <> 'DELETE' then
    select r.published_at into published from civic_issue.ward_releases r where r.month_start = new.month_start for update;
    if published is not null then raise exception 'Published ward rows are immutable'; end if;
    return new;
  end if;
  return old;
end;
$$;
create trigger guard_ward_release_rows before insert or update or delete on civic_issue.ward_release_rows
  for each row execute function civic_issue.guard_ward_release_rows();

create function civic_issue.public_count_band(total bigint)
returns text language sql immutable strict set search_path = ''
as $$
  select case when total = 0 then 'zero' when total < 5 then 'suppressed'
    when total < 10 then '5–9' when total < 20 then '10–19' when total < 50 then '20–49' else '50+' end;
$$;

create function civic_issue.public_rate_band(positive bigint, total bigint)
returns text language sql immutable strict set search_path = ''
as $$
  select case when positive < 5 or total - positive < 5 then null
    when positive::numeric / total < 0.25 then '0–24%'
    when positive::numeric / total < 0.50 then '25–49%'
    when positive::numeric / total < 0.75 then '50–74%' else '75–100%' end;
$$;

create function public.get_public_ward_snapshot()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'month_start', r.month_start, 'boundary_version', r.boundary_version, 'boundary_source', r.boundary_source,
    'attribution', r.attribution, 'generated_at', r.generated_at, 'published_at', r.published_at,
    'wards', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'corporation_code', w.corporation_code, 'ward_number', w.ward_number, 'ward_name', w.ward_name,
        'coverage', w.coverage, 'issue_volume', w.issue_volume, 'verification_rate', w.verification_rate,
        'sla_rate', w.sla_rate, 'sla_volume', w.sla_volume,
        'boundary', jsonb_build_object('type', 'MultiPolygon', 'coordinates', w.boundary->'coordinates')
      ) order by w.corporation_code, w.ward_number), '[]'::jsonb)
      from civic_issue.ward_release_rows w where w.month_start = r.month_start
    )
  )
  from civic_issue.ward_releases r
  where r.month_start = (select max(latest.month_start) from civic_issue.ward_releases latest where latest.published_at is not null)
    and r.withdrawn_at is null;
$$;

revoke execute on function civic_issue.public_count_band(bigint), civic_issue.public_rate_band(bigint, bigint),
  civic_issue.guard_ward_release(), civic_issue.guard_ward_release_rows() from public, anon, authenticated;
revoke all on function public.get_public_ward_snapshot() from public, anon, authenticated;
grant execute on function public.get_public_ward_snapshot() to anon, authenticated;

commit;
