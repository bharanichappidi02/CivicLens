begin;
create function public.admin_report_metrics(since_date date default null, before_date date default null)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare result jsonb;
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  if (since_date is null) <> (before_date is null) or before_date <= since_date
    or before_date - since_date > 366 then raise exception 'Invalid date range'; end if;

  with scoped as materialized (
    select id, category, severity, status, created_at, latitude, longitude
    from public.reports
    where since_date is null or (created_at >= (since_date::timestamp at time zone 'UTC')
      and created_at < (before_date::timestamp at time zone 'UTC'))
  ), weeks as (
    select date_trunc('week', created_at at time zone 'UTC')::date as week, count(*) as count
    from scoped where since_date is not null group by 1
  ), hotspots as (
    select round(latitude::numeric, 2) as lat, round(longitude::numeric, 2) as lng, count(*) as count
    from scoped where latitude is not null and status <> 'resolved'
    group by 1, 2 order by count desc, lat, lng limit 10
  ), oldest as (
    select id, category, created_at
    from scoped where status <> 'resolved'
    order by created_at, id limit 5
  )
  select jsonb_build_object(
    'total', count(*),
    'unresolved', count(*) filter (where status <> 'resolved'),
    'high', count(*) filter (where severity = 'high'),
    'resolved', count(*) filter (where status = 'resolved'),
    'urgent', count(*) filter (where status <> 'resolved' and severity = 'high'),
    'categories', (select coalesce(jsonb_object_agg(label, count), '{}') from
      (select category::text label, count(*) from scoped group by 1) counts),
    'severities', (select coalesce(jsonb_object_agg(label, count), '{}') from
      (select coalesce(severity::text, 'unrated') label, count(*) from scoped group by 1) counts),
    'statuses', (select coalesce(jsonb_object_agg(label, count), '{}') from
      (select status::text label, count(*) from scoped group by 1) counts),
    'weeks', (select coalesce(jsonb_object_agg(week, count), '{}') from weeks),
    'hotspots', (select coalesce(jsonb_agg(h order by count desc, lat, lng), '[]') from hotspots h),
    'oldest', (select coalesce(jsonb_agg(o order by created_at, id), '[]') from oldest o)
  ) into result from scoped;
  return result;
end;
$$;
revoke all on function public.admin_report_metrics(date, date) from public, anon;
grant execute on function public.admin_report_metrics(date, date) to authenticated;
commit;
