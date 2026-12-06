begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resolution-evidence', 'resolution-evidence', false, 5242880, array['image/jpeg']);

create table civic_issue.resolution_attempts (
  id uuid primary key,
  issue_id uuid not null references civic_issue.issues (id),
  before_report_id uuid not null references public.reports (id),
  before_path text not null,
  after_path text not null unique,
  before_sha256 text not null check (before_sha256 ~ '^[0-9a-f]{64}$'),
  after_sha256 text not null unique check (after_sha256 ~ '^[0-9a-f]{64}$'),
  details text not null check (char_length(btrim(details)) between 1 and 2000),
  submitted_by uuid not null references auth.users (id),
  submitted_at timestamptz not null default clock_timestamp(),
  previous_state text not null check (previous_state in ('new', 'triaged', 'assigned', 'in_progress')),
  verdict text check (verdict in ('verified', 'rejected')),
  review_note text check (char_length(btrim(review_note)) between 1 and 2000),
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  check (before_sha256 <> after_sha256),
  check (reviewed_by is null or reviewed_by <> submitted_by),
  check (
    (verdict is null and review_note is null and reviewed_by is null and reviewed_at is null)
    or (verdict is not null and review_note is not null and reviewed_by is not null and reviewed_at is not null)
  )
);
create unique index resolution_one_pending_attempt on civic_issue.resolution_attempts (issue_id) where verdict is null;
create index resolution_issue_history on civic_issue.resolution_attempts (issue_id, submitted_at desc, id);
alter table civic_issue.resolution_attempts enable row level security;
revoke all on civic_issue.resolution_attempts from public, anon, authenticated;

create function public.admin_can_access_resolution_photo(object_path text, cleanup boolean)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select public.is_civic_admin()) and (
    case when cleanup then
      split_part(object_path, '/', 1) = auth.uid()::text
      and not exists (select 1 from civic_issue.resolution_attempts a where a.after_path = object_path)
    else
      exists (select 1 from civic_issue.resolution_attempts a where a.after_path = object_path)
    end
  ), false);
$$;

create policy "Admins can stage their own resolution photo"
  on storage.objects for insert to authenticated with check (
    bucket_id = 'resolution-evidence' and (select public.is_civic_admin())
    and (storage.foldername(name)) = array[(select auth.uid())::text]
    and storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  );
create policy "Admins can read attached or own staged resolution photos"
  on storage.objects for select to authenticated using (
    bucket_id = 'resolution-evidence' and (
      public.admin_can_access_resolution_photo(name, false)
      or (owner_id = (select auth.uid())::text and public.admin_can_access_resolution_photo(name, true))
    )
  );
create policy "Admins can delete only their unattached resolution photos"
  on storage.objects for delete to authenticated using (
    bucket_id = 'resolution-evidence' and owner_id = (select auth.uid())::text
    and public.admin_can_access_resolution_photo(name, true)
  );

create function public.admin_submit_issue_resolution(
  target_issue uuid, attempt uuid, source_report uuid, repair_details text, before_digest text, after_digest text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  state_before text;
  original_path text;
  evidence_path text := actor::text || '/' || attempt::text || '.jpg';
begin
  perform 1 from public.admin_profiles where user_id = actor for key share;
  if not found then raise insufficient_privilege; end if;
  select state into state_before from civic_issue.issues where id = target_issue for update;

  if exists (select 1 from civic_issue.resolution_attempts a where a.id = attempt and a.issue_id = target_issue
    and a.submitted_by = actor and a.before_report_id = source_report and a.details = btrim(repair_details)
    and a.before_sha256 = before_digest and a.after_sha256 = after_digest) then return; end if;
  if state_before is null or state_before not in ('new', 'triaged', 'assigned', 'in_progress') then
    raise exception 'Issue cannot accept resolution evidence' using errcode = '22023';
  end if;
  select r.image_path into original_path from public.reports r
    join civic_issue.report_links l on l.report_id = r.id and l.ended_at is null
    where r.id = source_report and l.issue_id = target_issue;
  if original_path is null then raise exception 'Before photo must belong to a linked report' using errcode = '22023'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'report-images' and o.name = original_path) then
    raise exception 'Before photo is unavailable' using errcode = '22023';
  end if;
  perform 1 from storage.objects o where o.bucket_id = 'resolution-evidence' and o.name = evidence_path
    and o.owner_id = actor::text for update;
  if not found then raise exception 'After photo is unavailable' using errcode = '22023'; end if;

  insert into civic_issue.resolution_attempts (
    id, issue_id, before_report_id, before_path, after_path, before_sha256, after_sha256, details, submitted_by, previous_state
  ) values (
    attempt, target_issue, source_report, original_path, evidence_path, before_digest, after_digest, btrim(repair_details), actor, state_before
  );
  update civic_issue.issues set state = 'awaiting_verification' where id = target_issue;
end;
$$;

create function public.admin_review_issue_resolution(target_issue uuid, attempt uuid, outcome text, reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  submitted civic_issue.resolution_attempts%rowtype;
  issue_state text;
  decision_time timestamptz;
  cycle bigint;
  milestone record;
begin
  perform 1 from public.admin_profiles where user_id = actor for key share;
  if not found then raise insufficient_privilege; end if;
  if outcome is null or outcome not in ('verified', 'rejected') or reason is null
    or char_length(btrim(reason)) not between 1 and 2000 then
    raise exception 'A valid review decision and reason are required' using errcode = '22023';
  end if;
  select state into issue_state from civic_issue.issues where id = target_issue for update;
  select a.* into submitted from civic_issue.resolution_attempts a where a.id = attempt and a.issue_id = target_issue;
  if not found or submitted.submitted_by = actor then raise insufficient_privilege; end if;
  if submitted.verdict = outcome and submitted.reviewed_by = actor and submitted.review_note = btrim(reason) then return; end if;
  if issue_state <> 'awaiting_verification' or submitted.verdict is not null then
    raise exception 'Evidence is no longer awaiting review' using errcode = '22023';
  end if;
  if outcome = 'verified' and (
    not exists (select 1 from storage.objects o where o.bucket_id = 'report-images' and o.name = submitted.before_path)
    or not exists (select 1 from storage.objects o where o.bucket_id = 'resolution-evidence' and o.name = submitted.after_path)
  ) then raise exception 'Both evidence photos must be present' using errcode = '22023'; end if;
  decision_time := clock_timestamp();

  update civic_issue.resolution_attempts set verdict = outcome, review_note = btrim(reason),
    reviewed_by = actor, reviewed_at = decision_time where id = attempt;
  update civic_issue.issues set state = case when outcome = 'verified' then 'verified' else submitted.previous_state end
    where id = target_issue;
  if outcome = 'verified' then
    update civic_issue.sla_cycles set closed_at = decision_time
      where issue_id = target_issue and closed_at is null returning id into cycle;
    if found then
      update civic_issue.sla_milestones set attained_at = decision_time
        where cycle_id = cycle and kind = 'verification' and attained_at is null;
      for milestone in select id from civic_issue.sla_milestones where cycle_id = cycle loop
        perform civic_issue.evaluate_sla_milestone(milestone.id, decision_time);
      end loop;
    end if;
  end if;
end;
$$;

create function public.admin_get_issue_resolutions(target_issue uuid)
returns table (
  id uuid, before_path text, after_path text, details text, submitted_at timestamptz,
  verdict text, review_note text, reviewed_at timestamptz, can_review boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  return query select a.id, a.before_path, a.after_path, a.details, a.submitted_at,
    a.verdict, a.review_note, a.reviewed_at, a.verdict is null and a.submitted_by <> auth.uid()
  from civic_issue.resolution_attempts a where a.issue_id = target_issue
  order by a.submitted_at desc, a.id limit 20;
end;
$$;

revoke all on function public.admin_can_access_resolution_photo(text, boolean) from public, anon, authenticated;
revoke all on function public.admin_submit_issue_resolution(uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_review_issue_resolution(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_get_issue_resolutions(uuid) from public, anon, authenticated;
grant execute on function public.admin_can_access_resolution_photo(text, boolean) to authenticated;
grant execute on function public.admin_submit_issue_resolution(uuid, uuid, uuid, text, text, text) to authenticated;
grant execute on function public.admin_review_issue_resolution(uuid, uuid, text, text) to authenticated;
grant execute on function public.admin_get_issue_resolutions(uuid) to authenticated;

commit;
