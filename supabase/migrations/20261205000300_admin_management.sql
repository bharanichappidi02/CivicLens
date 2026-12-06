begin;

create table public.admin_profiles (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create table public.report_status_history (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.reports on delete cascade,
  actor_id uuid references auth.users on delete set null,
  previous_status public.report_status,
  status public.report_status not null,
  note text check (char_length(btrim(note)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create table public.report_resolutions (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.reports on delete cascade,
  actor_id uuid references auth.users on delete set null,
  details text not null check (char_length(btrim(details)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.report_status_history (report_id, id desc);
create index on public.report_resolutions (report_id, id desc);
create index on public.reports (created_at desc, id desc);

alter table public.admin_profiles enable row level security;
alter table public.report_status_history enable row level security;
alter table public.report_resolutions enable row level security;
revoke all on public.admin_profiles, public.report_status_history, public.report_resolutions from public, anon, authenticated;
grant select on public.admin_profiles, public.report_status_history, public.report_resolutions to authenticated;

create policy "Read own admin membership" on public.admin_profiles for select to authenticated
  using (user_id = (select auth.uid()));

create function public.is_civic_admin() returns boolean
language sql stable security invoker set search_path = ''
as $$ select exists(select 1 from public.admin_profiles where user_id = (select auth.uid())); $$;
revoke all on function public.is_civic_admin() from public, anon;
grant execute on function public.is_civic_admin() to authenticated;

create policy "Admins read reports" on public.reports for select to authenticated
  using ((select public.is_civic_admin()));
create policy "Admins read status history" on public.report_status_history for select to authenticated
  using ((select public.is_civic_admin()));
create policy "Admins read resolutions" on public.report_resolutions for select to authenticated
  using ((select public.is_civic_admin()));
create policy "Admins read attached report photos" on storage.objects for select to authenticated
  using (bucket_id = 'report-images' and (select public.is_civic_admin())
    and exists (select 1 from public.reports where image_path = storage.objects.name));

insert into public.report_status_history (report_id, status, created_at)
select id, status, created_at from public.reports;

create function public.log_report_submission() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.report_status_history (report_id, status, created_at)
  values (new.id, new.status, new.created_at);
  return new;
end;
$$;
revoke all on function public.log_report_submission() from public, anon, authenticated;
create trigger log_report_submission after insert on public.reports
for each row execute function public.log_report_submission();

create function public.admin_update_report(
  target uuid, expected public.report_status, next_status public.report_status,
  admin_note text, resolution text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  current_status public.report_status;
begin
  perform 1 from public.admin_profiles where user_id = actor for key share;
  if not found then raise insufficient_privilege; end if;
  select status into current_status from public.reports where id = target for update;
  if not found then raise exception 'Report not found'; end if;
  if current_status is distinct from expected then raise exception 'Report status changed'; end if;
  admin_note := nullif(btrim(admin_note), '');
  resolution := nullif(btrim(resolution), '');
  if next_status is null or
    (current_status = next_status and admin_note is null and resolution is null) or
    (next_status = 'resolved' and current_status <> 'resolved' and resolution is null) or
    (next_status <> 'resolved' and resolution is not null)
  then raise exception 'Invalid report update'; end if;

  if current_status <> next_status then
    update public.reports set status = next_status where id = target;
  end if;
  insert into public.report_status_history (report_id, actor_id, previous_status, status, note)
    values (target, actor, current_status, next_status, admin_note);
  if resolution is not null then
    insert into public.report_resolutions (report_id, actor_id, details)
      values (target, actor, resolution);
  end if;
end;
$$;
revoke all on function public.admin_update_report(uuid, public.report_status, public.report_status, text, text) from public, anon;
grant execute on function public.admin_update_report(uuid, public.report_status, public.report_status, text, text) to authenticated;

commit;
