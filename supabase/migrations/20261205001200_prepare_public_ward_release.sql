begin;

alter table civic_issue.ward_boundary_sets
  add column public_reuse_approved_at timestamptz,
  add column public_attribution text,
  add check (public_reuse_approved_at is null or coalesce(btrim(public_attribution) <> '', false));

-- Only trusted operators set this in the live project. Demo has no publication gate row.
create table civic_issue.live_ward_publication (
  singleton boolean primary key check (singleton),
  approved_at timestamptz not null
);
alter table civic_issue.live_ward_publication enable row level security;
revoke all on civic_issue.live_ward_publication from public, anon, authenticated;

create function civic_issue.prepare_ward_release(period_start date, boundary_set uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  opens timestamptz;
  closes timestamptz;
  catalog civic_issue.ward_boundary_sets%rowtype;
begin
  if period_start is null or extract(day from period_start) <> 1 then raise exception 'Expected the first day of a closed month'; end if;
  opens := period_start::timestamp at time zone 'Asia/Kolkata';
  closes := (period_start + interval '1 month') at time zone 'Asia/Kolkata';
  if closes > clock_timestamp() then raise exception 'The reporting month is still open'; end if;
  if not exists (select 1 from civic_issue.live_ward_publication where singleton and approved_at <= clock_timestamp() for share) then
    raise exception 'Live ward publication is disabled';
  end if;
  select b.* into catalog from civic_issue.ward_boundary_sets b where b.id = boundary_set
    and b.approved_at <= clock_timestamp() and b.public_reuse_approved_at <= clock_timestamp()
    and b.effective_date <= period_start for share;
  if not found then raise exception 'Boundary approval and public reuse approval are required'; end if;
  if not exists (select 1 from civic_issue.wards where boundary_set_id = boundary_set) then
    raise exception 'Boundary set has no wards';
  end if;

  insert into civic_issue.ward_releases (month_start, boundary_version, boundary_source, attribution)
    values (period_start, catalog.artifact_sha256, catalog.source_url, catalog.public_attribution);
  insert into civic_issue.ward_release_rows (
    month_start, corporation_code, ward_number, ward_name, coverage, issue_volume,
    verification_rate, sla_rate, sla_volume, boundary
  )
  with latest_routing as materialized (
    select distinct on (r.issue_id) r.issue_id, r.ward_id, r.boundary_set_id
    from civic_issue.issue_routing r
    where r.evaluated_at < closes
    order by r.issue_id, r.id desc
  ), issue_totals as (
    select r.ward_id, count(*) as total,
      count(*) filter (where exists (
        select 1 from civic_issue.resolution_attempts a where a.issue_id = i.id
          and a.verdict = 'verified' and a.reviewed_at < closes
      )) as verified
    from civic_issue.issues i join latest_routing r on r.issue_id = i.id
    where i.created_at >= opens and i.created_at < closes and r.boundary_set_id = boundary_set
    group by r.ward_id
  ), sla_issues as (
    select r.ward_id, c.issue_id, bool_and(m.attained_at is not null and m.attained_at <= m.due_at) as on_time
    from civic_issue.sla_milestones m join civic_issue.sla_cycles c on c.id = m.cycle_id
    join latest_routing r on r.issue_id = c.issue_id
    where m.kind = 'verification' and m.due_at >= opens and m.due_at < closes
      and (c.closed_at is null or c.closed_at >= m.due_at or m.attained_at is not null)
      and r.boundary_set_id = boundary_set
    group by r.ward_id, c.issue_id
  ), sla_totals as (
    select s.ward_id, count(*) as total, count(*) filter (where s.on_time) as on_time from sla_issues s group by s.ward_id
  )
  select period_start, w.corporation_code, w.ward_number, w.name,
    case when w.routing_verified_at < closes then 'covered' else 'unavailable' end,
    case when w.routing_verified_at < closes then civic_issue.public_count_band(coalesce(i.total, 0)) end,
    case when w.routing_verified_at < closes then civic_issue.public_rate_band(i.verified, i.total) end,
    case when w.routing_verified_at < closes then privacy.sla_rate end,
    case when w.routing_verified_at < closes and privacy.sla_rate is not null then civic_issue.public_count_band(s.total) end,
    extensions.st_asgeojson(w.boundary, 9, 0)::jsonb
  from civic_issue.wards w left join issue_totals i on i.ward_id = w.id
  left join sla_totals s on s.ward_id = w.id
  cross join lateral (select civic_issue.public_rate_band(s.on_time, s.total) as sla_rate) privacy
  where w.boundary_set_id = boundary_set;
end;
$$;

create function civic_issue.publish_ward_release(period_start date)
returns void
language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from civic_issue.live_ward_publication where singleton and approved_at <= clock_timestamp() for share) then
    raise exception 'Live ward publication is disabled';
  end if;
  update civic_issue.ward_releases r set published_at = clock_timestamp()
  where r.month_start = period_start and r.published_at is null
    and exists (select 1 from civic_issue.ward_release_rows w where w.month_start = r.month_start)
    and exists (select 1 from civic_issue.ward_boundary_sets b where b.artifact_sha256 = r.boundary_version
      and b.public_reuse_approved_at <= clock_timestamp());
  if not found then raise exception 'No eligible ward release is ready'; end if;
end;
$$;

revoke execute on function civic_issue.prepare_ward_release(date, uuid), civic_issue.publish_ward_release(date) from public, anon, authenticated;

commit;
