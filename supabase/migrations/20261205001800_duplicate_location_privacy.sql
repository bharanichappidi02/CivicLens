begin;

revoke all on public.report_duplicate_candidates from public, anon, authenticated;
drop policy "Citizens can read recent approximate issue locations" on public.report_duplicate_candidates;
drop policy "Citizens can project only matching metadata from their own report" on public.report_duplicate_candidates;

alter function public.refresh_report_duplicate_candidate() security definer;
revoke execute on function public.refresh_report_duplicate_candidate() from public, anon, authenticated;

alter function public.find_possible_report_duplicates(public.report_category, double precision, double precision)
  set schema civic_issue;
revoke all on function civic_issue.find_possible_report_duplicates(public.report_category, double precision, double precision)
  from public, anon, authenticated;

create function public.find_possible_report_duplicates(
  issue_category public.report_category, issue_latitude double precision, issue_longitude double precision
) returns table (report_id uuid, category public.report_category, status public.report_status, distance_meters integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  return query select * from civic_issue.find_possible_report_duplicates(issue_category, issue_latitude, issue_longitude);
end;
$$;
revoke all on function public.find_possible_report_duplicates(public.report_category, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.find_possible_report_duplicates(public.report_category, double precision, double precision)
  to authenticated;

create function public.has_nearby_report(
  issue_category public.report_category, issue_latitude double precision, issue_longitude double precision
) returns boolean language sql stable security definer set search_path = '' as $$
  select case when issue_latitude between -90 and 90 and issue_longitude between -180 and 180 then exists (
    select 1 from civic_issue.find_possible_report_duplicates(issue_category,
      round(issue_latitude::numeric, 3)::double precision,
      round(issue_longitude::numeric, 3)::double precision)
  ) else false end;
$$;
revoke all on function public.has_nearby_report(public.report_category, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.has_nearby_report(public.report_category, double precision, double precision)
  to service_role;

commit;
