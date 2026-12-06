begin;

alter table civic_issue.ward_release_rows
  add column resolved_volume text check (resolved_volume in ('5–9', '10–19', '20–49', '50+')),
  add column open_volume text check (open_volume in ('5–9', '10–19', '20–49', '50+')),
  add column resolution_time text check (resolution_time in ('Under 1 day', '1–6 days', '7–29 days', '30+ days')),
  add column sla_breach_rate text check (sla_breach_rate in ('0–24%', '25–49%', '50–74%', '75–100%')),
  add column recurring_categories public.report_category[];

create table civic_issue.heatmap_releases (
  month_start date primary key check (extract(day from month_start) = 1),
  generated_at timestamptz not null default clock_timestamp(),
  published_at timestamptz check (published_at >= generated_at),
  withdrawn_at timestamptz check (withdrawn_at is null or (published_at is not null and withdrawn_at >= published_at))
);
create table civic_issue.heatmap_cells (
  month_start date not null references civic_issue.heatmap_releases(month_start),
  category public.report_category not null,
  x integer not null check (x between -9000 and 8999),
  y integer not null check (y between -4500 and 4499),
  volume text not null check (volume in ('5–9', '10–19', '20–49', '50+')),
  primary key (month_start, category, x, y)
);
alter table civic_issue.heatmap_releases enable row level security;
alter table civic_issue.heatmap_cells enable row level security;
revoke all on civic_issue.heatmap_releases, civic_issue.heatmap_cells from public, anon, authenticated;

create trigger guard_heatmap_release before update or delete on civic_issue.heatmap_releases
for each row execute function civic_issue.guard_ward_release();
create function civic_issue.guard_heatmap_cell() returns trigger
language plpgsql set search_path = '' as $$
declare
  parent_month date;
begin
  -- Check both parents for UPDATE so a published cell cannot be moved to a draft.
  for parent_month in select r.month_start from civic_issue.heatmap_releases r
    where (tg_op <> 'INSERT' and r.month_start = old.month_start)
       or (tg_op <> 'DELETE' and r.month_start = new.month_start)
    order by r.month_start for update
  loop
    if exists (select 1 from civic_issue.heatmap_releases r where r.month_start = parent_month
        and r.published_at is not null) then
      raise exception 'Published heatmap cells are immutable';
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger guard_heatmap_cell before insert or update or delete on civic_issue.heatmap_cells
for each row execute function civic_issue.guard_heatmap_cell();

create function civic_issue.prepare_impact_release(period_start date, boundary_set uuid default null)
returns void language plpgsql set search_path = '' as $$
declare
  opens timestamptz;
  closes timestamptz;
begin
  if period_start is null or not isfinite(period_start) or extract(day from period_start) <> 1 then raise invalid_parameter_value; end if;
  opens := period_start::timestamp at time zone 'Asia/Kolkata';
  closes := (period_start + interval '1 month') at time zone 'Asia/Kolkata';
  if closes > clock_timestamp() then raise invalid_parameter_value; end if;
  if not exists (select 1 from civic_issue.live_ward_publication where singleton and approved_at <= clock_timestamp() for share) then
    raise exception 'Public impact publication is disabled';
  end if;

  insert into civic_issue.heatmap_releases (month_start) values (period_start);
  insert into civic_issue.heatmap_cells (month_start, category, x, y, volume)
  select period_start, i.category, floor(extensions.st_x(p.position::extensions.geometry) * 50)::integer,
    floor(extensions.st_y(p.position::extensions.geometry) * 50)::integer, civic_issue.public_count_band(count(*))
  from civic_issue.issues i join civic_issue.issue_points p on p.issue_id = i.id
  where i.created_at >= opens and i.created_at < closes
    and extensions.st_x(p.position::extensions.geometry) < 180 and extensions.st_y(p.position::extensions.geometry) < 90
  group by 2, 3, 4 having count(*) >= 5;

  if boundary_set is null then return; end if;
  perform civic_issue.prepare_ward_release(period_start, boundary_set);
  with latest_routing as materialized (
    select distinct on (r.issue_id) r.issue_id, r.ward_id, r.boundary_set_id
    from civic_issue.issue_routing r where r.evaluated_at < closes order by r.issue_id, r.id desc
  ), cohort as materialized (
    select i.id, r.ward_id, i.category, i.created_at,
      (select min(a.reviewed_at) from civic_issue.resolution_attempts a where a.issue_id = i.id
        and a.verdict = 'verified' and a.reviewed_at >= i.created_at and a.reviewed_at < closes) as repaired
    from civic_issue.issues i join latest_routing r on r.issue_id = i.id
    where r.boundary_set_id = boundary_set and i.created_at >= opens and i.created_at < closes
  ), totals as (
    select ward_id, count(*) as total, count(repaired) as resolved,
      extract(epoch from avg(repaired - created_at)) / 86400 as days
    from cohort group by ward_id
  ), recurring as (
    select ward_id, array_agg(category order by category) as categories
    from (select c.ward_id, c.category from cohort c join totals t on t.ward_id = c.ward_id
      group by c.ward_id, c.category, t.total having count(*) >= 5 and t.total - count(*) >= 5) counts
    group by ward_id
  ), sla_issues as (
    select r.ward_id, c.issue_id, bool_or(m.attained_at is null or m.attained_at > m.due_at) as breached
    from civic_issue.sla_milestones m join civic_issue.sla_cycles c on c.id = m.cycle_id
    join latest_routing r on r.issue_id = c.issue_id
    where m.kind = 'verification' and m.due_at >= opens and m.due_at < closes
      and (c.closed_at is null or c.closed_at >= m.due_at or m.attained_at is not null)
      and r.boundary_set_id = boundary_set
    group by r.ward_id, c.issue_id
  ), rates as (
    select ward_id, civic_issue.public_rate_band(count(*) filter (where breached), count(*)) as rate
    from sla_issues group by ward_id
  )
  update civic_issue.ward_release_rows row
  set resolved_volume = case when t.resolved >= 5 and t.total - t.resolved >= 5 then civic_issue.public_count_band(t.resolved) end,
    open_volume = case when t.resolved >= 5 and t.total - t.resolved >= 5 then civic_issue.public_count_band(t.total - t.resolved) end,
    resolution_time = case when t.resolved < 5 or t.total - t.resolved < 5 then null
      when t.days < 1 then 'Under 1 day' when t.days < 7 then '1–6 days'
      when t.days < 30 then '7–29 days' else '30+ days' end,
    sla_breach_rate = rates.rate, recurring_categories = recurring.categories
  from civic_issue.wards w left join totals t on t.ward_id = w.id
    left join recurring on recurring.ward_id = w.id left join rates on rates.ward_id = w.id
  where row.month_start = period_start and row.coverage = 'covered' and w.boundary_set_id = boundary_set
    and row.ward_number = w.ward_number and row.corporation_code = w.corporation_code;
end;
$$;

create function civic_issue.publish_impact_heatmap(period_start date)
returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from civic_issue.live_ward_publication where singleton and approved_at <= clock_timestamp() for share) then
    raise exception 'Public impact publication is disabled';
  end if;
  update civic_issue.heatmap_releases set published_at = clock_timestamp()
  where month_start = period_start and published_at is null;
  if not found then raise exception 'No eligible heatmap release is ready'; end if;
end;
$$;

create function public.get_public_ward_impact()
returns jsonb language sql stable security definer set search_path = '' as $$
  select s || jsonb_build_object('wards', (
    select coalesce(jsonb_agg(w || jsonb_build_object(
      'resolved_volume', r.resolved_volume, 'open_volume', r.open_volume,
      'resolution_time', r.resolution_time, 'sla_breach_rate', r.sla_breach_rate,
      'recurring_categories', coalesce(to_jsonb(r.recurring_categories), '[]'::jsonb)
    ) order by position), '[]'::jsonb)
    from jsonb_array_elements(s->'wards') with ordinality as wards(w, position)
    join civic_issue.ward_release_rows r on r.month_start = (s->>'month_start')::date
      and r.corporation_code = w->>'corporation_code' and r.ward_number = w->>'ward_number'
  ))
  from public.get_public_ward_snapshot() s where s is not null;
$$;

create function public.get_public_issue_heatmap(first_month date, last_month date, issue_category public.report_category)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if first_month is null or last_month is null or issue_category is null
    or not isfinite(first_month) or not isfinite(last_month)
    or extract(day from first_month) <> 1 or extract(day from last_month) <> 1
    or last_month < first_month or last_month >= first_month + interval '12 months' then
    raise invalid_parameter_value;
  end if;
  return (
    select jsonb_build_object(
      'month_count', count(distinct r.month_start),
      'cells', coalesce(jsonb_agg(jsonb_build_object('month', c.month_start, 'x', c.x, 'y', c.y, 'volume', c.volume)
        order by c.month_start, c.x, c.y) filter (where c.x is not null), '[]'::jsonb)
    )
    from civic_issue.heatmap_releases r left join civic_issue.heatmap_cells c
      on c.month_start = r.month_start and c.category = issue_category
    where r.month_start between first_month and last_month and r.published_at is not null and r.withdrawn_at is null
  );
end;
$$;

revoke all on function civic_issue.guard_heatmap_cell(), civic_issue.prepare_impact_release(date, uuid),
  civic_issue.publish_impact_heatmap(date), public.get_public_ward_impact(),
  public.get_public_issue_heatmap(date, date, public.report_category) from public, anon, authenticated;
grant execute on function public.get_public_ward_impact(),
  public.get_public_issue_heatmap(date, date, public.report_category) to anon, authenticated;

commit;
