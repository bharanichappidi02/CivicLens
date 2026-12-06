begin;

create type public.report_analysis_status as enum ('not_requested', 'completed', 'failed');
create type public.report_severity as enum ('low', 'medium', 'high');

alter table public.reports
  add column latitude double precision,
  add column longitude double precision,
  add column severity public.report_severity,
  add column analysis_status public.report_analysis_status not null default 'not_requested',
  add column ai_findings jsonb,
  add column analysis_receipt text,
  add constraint reports_coordinates_valid check (
    (latitude is null and longitude is null) or
    (latitude is not null and longitude is not null
      and latitude between -90 and 90 and longitude between -180 and 180)
  ),
  add constraint reports_analysis_consistent check (
    (analysis_status = 'not_requested' and ai_findings is null and analysis_receipt is null)
    or (image_path is not null and analysis_receipt is not null
      and char_length(analysis_receipt) between 20 and 12000 and (
        (analysis_status = 'failed' and ai_findings is null)
        or (analysis_status = 'completed' and ai_findings is not null and jsonb_typeof(ai_findings) = 'object'
          and octet_length(ai_findings::text) <= 8000)
      ))
  );

grant insert (latitude, longitude, severity, analysis_status, ai_findings, analysis_receipt)
  on public.reports to authenticated;

-- Only approximate coordinates and issue metadata enter this shared projection.
create table public.report_duplicate_candidates (
  report_id uuid primary key references public.reports (id) on delete cascade,
  category public.report_category not null,
  status public.report_status not null,
  approximate_latitude numeric(6, 3) not null,
  approximate_longitude numeric(6, 3) not null,
  created_at timestamptz not null
);

create index duplicate_candidates_category_created_idx
  on public.report_duplicate_candidates (category, created_at desc);

alter table public.report_duplicate_candidates enable row level security;
revoke all on public.report_duplicate_candidates from public, anon, authenticated;
grant select, insert on public.report_duplicate_candidates to authenticated;

create policy "Citizens can read recent approximate issue locations"
  on public.report_duplicate_candidates for select to authenticated
  using (created_at >= now() - interval '30 days');

create policy "Citizens can project only matching metadata from their own report"
  on public.report_duplicate_candidates for insert to authenticated
  with check (exists (
    select 1 from public.reports as r
    where r.id = report_id and r.reporter_id = (select auth.uid())
      and r.category = report_duplicate_candidates.category
      and r.status = report_duplicate_candidates.status
      and r.created_at = report_duplicate_candidates.created_at
      and round(r.latitude::numeric, 3) = approximate_latitude
      and round(r.longitude::numeric, 3) = approximate_longitude
  ));

create function public.refresh_report_duplicate_candidate()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    delete from public.report_duplicate_candidates where report_id = new.id;
  end if;

  if new.latitude is not null and new.longitude is not null then
    insert into public.report_duplicate_candidates
      (report_id, category, status, approximate_latitude, approximate_longitude, created_at)
    values
      (new.id, new.category, new.status, round(new.latitude::numeric, 3),
       round(new.longitude::numeric, 3), new.created_at);
  end if;

  return new;
end;
$$;

revoke execute on function public.refresh_report_duplicate_candidate() from public, anon;
grant execute on function public.refresh_report_duplicate_candidate() to authenticated;

create trigger refresh_report_duplicate_candidate
after insert or update of category, status, latitude, longitude, created_at on public.reports
for each row execute function public.refresh_report_duplicate_candidate();

create function public.find_possible_report_duplicates(
  issue_category public.report_category,
  issue_latitude double precision,
  issue_longitude double precision
) returns table (
  report_id uuid, category public.report_category, status public.report_status, distance_meters integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select candidate.report_id, candidate.category, candidate.status, round(candidate.distance)::integer
  from (
    select r.report_id, r.category, r.status, r.created_at,
      12742000 * asin(sqrt(least(1.0,
        power(sin(radians(r.approximate_latitude::double precision - issue_latitude) / 2), 2)
        + cos(radians(issue_latitude)) * cos(radians(r.approximate_latitude::double precision))
        * power(sin(radians(r.approximate_longitude::double precision - issue_longitude) / 2), 2)
      ))) as distance
    from public.report_duplicate_candidates r
    where r.category = issue_category and r.created_at >= now() - interval '30 days'
      and issue_latitude between -90 and 90 and issue_longitude between -180 and 180
      and abs(r.approximate_latitude::double precision - issue_latitude) <= 0.003
  ) candidate
  where candidate.distance <= 250
  order by candidate.distance, candidate.created_at desc, candidate.report_id
  limit 5;
$$;

revoke execute on function public.find_possible_report_duplicates(public.report_category, double precision, double precision) from public, anon;
grant execute on function public.find_possible_report_duplicates(public.report_category, double precision, double precision) to authenticated;

commit;
