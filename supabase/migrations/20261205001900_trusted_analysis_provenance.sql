begin;

revoke insert (analysis_status, ai_findings, analysis_receipt) on public.reports from public, anon, authenticated;

alter table public.reports add column analysis_validated_at timestamptz
  check (analysis_validated_at is null or analysis_status in ('completed', 'failed'));

create function public.submit_trusted_report(actor uuid, submission jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  input public.reports;
begin
  if actor is null or jsonb_typeof(submission) is distinct from 'object' then
    raise invalid_parameter_value;
  end if;
  select * into input from jsonb_populate_record(null::public.reports, submission);
  insert into public.reports (
    reporter_id, submission_key, category, description, location_text, image_path,
    latitude, longitude, location_accuracy_meters, severity, analysis_status,
    ai_findings, analysis_receipt, analysis_validated_at
  ) values (
    actor, input.submission_key, input.category, input.description, input.location_text, input.image_path,
    input.latitude, input.longitude, input.location_accuracy_meters, input.severity,
    coalesce(input.analysis_status, 'not_requested'), input.ai_findings, input.analysis_receipt,
    case when input.analysis_status in ('completed', 'failed') then clock_timestamp() end
  );
end;
$$;
revoke all on function public.submit_trusted_report(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.submit_trusted_report(uuid, jsonb) to service_role;

commit;
