begin;

create schema civic_issue;
revoke all on schema civic_issue from public, anon, authenticated;

create table civic_issue.issues (
  id uuid primary key default gen_random_uuid(),
  anchor_report_id uuid not null unique references public.reports (id),
  category public.report_category not null,
  state text not null default 'new' check (
    state in ('new', 'triaged', 'assigned', 'in_progress', 'awaiting_verification', 'verified', 'closed_unverified')
  ),
  created_at timestamptz not null default now()
);

create table civic_issue.report_links (
  id bigint generated always as identity primary key,
  issue_id uuid not null references civic_issue.issues (id),
  report_id uuid not null references public.reports (id),
  linked_by uuid references auth.users (id) on delete set null,
  linked_at timestamptz not null default now(),
  ended_at timestamptz,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  check (ended_at is null or ended_at >= linked_at)
);
create unique index issue_report_one_active_link on civic_issue.report_links (report_id) where ended_at is null;
create index issue_report_members on civic_issue.report_links (issue_id) where ended_at is null;

alter table civic_issue.issues enable row level security;
alter table civic_issue.report_links enable row level security;
revoke all on all tables in schema civic_issue from public, anon, authenticated;

create function public.admin_get_report_issue(target_report uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  return (
    select link.issue_id from civic_issue.report_links as link
    where link.report_id = target_report and link.ended_at is null
  );
end;
$$;

create function public.admin_link_report_issue(target_report uuid, target_issue uuid, decision_reason text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  report_category public.report_category;
  active_issue uuid;
  destination uuid;
begin
  perform 1 from public.admin_profiles where user_id = actor for key share;
  if not found then raise insufficient_privilege; end if;

  decision_reason := nullif(btrim(decision_reason), '');
  if decision_reason is null or char_length(decision_reason) > 500 then
    raise exception 'Enter a reason of 1 to 500 characters' using errcode = '22023';
  end if;

  select r.category into report_category from public.reports as r
    where r.id = target_report for update;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;

  select link.issue_id into active_issue from civic_issue.report_links as link
    where link.report_id = target_report and link.ended_at is null;
  if found then
    if active_issue = target_issue or (target_issue is null and exists (
      select 1 from civic_issue.issues as issue
      where issue.id = active_issue and issue.anchor_report_id = target_report
    )) then return active_issue; end if;
    raise exception 'Report already has an issue' using errcode = '23505';
  end if;

  if target_issue is null then
    insert into civic_issue.issues (anchor_report_id, category)
      values (target_report, report_category) returning id into destination;
  else
    select issue.id into destination from civic_issue.issues as issue
      where issue.id = target_issue and issue.category = report_category
      and issue.state not in ('verified', 'closed_unverified') for update;
    if not found then raise exception 'Open issue in the same category required' using errcode = '22023'; end if;
  end if;

  insert into civic_issue.report_links (issue_id, report_id, linked_by, reason)
    values (destination, target_report, actor, decision_reason);
  return destination;
end;
$$;

revoke all on function public.admin_get_report_issue(uuid) from public, anon, authenticated;
revoke all on function public.admin_link_report_issue(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_get_report_issue(uuid) to authenticated;
grant execute on function public.admin_link_report_issue(uuid, uuid, text) to authenticated;

commit;
