begin;

alter table public.reports
  add column submission_key uuid not null default gen_random_uuid(),
  add constraint reports_reporter_submission_key_unique unique (reporter_id, submission_key);

grant insert (submission_key) on public.reports to authenticated;

commit;
