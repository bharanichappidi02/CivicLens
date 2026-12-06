begin;

revoke insert (category, description, location_text, submission_key, latitude, longitude, severity, location_accuracy_meters)
  on public.reports from public, anon, authenticated;
revoke insert on public.reports from public, anon, authenticated;

create table civic_issue.request_budgets (
  operation text not null,
  actor_id uuid not null,
  window_start timestamptz not null,
  used integer not null check (used > 0),
  primary key (operation, actor_id)
);
create index request_budget_expiry on civic_issue.request_budgets (operation, window_start);

create table civic_issue.request_leases (
  id uuid primary key,
  operation text not null,
  actor_id uuid not null,
  expires_at timestamptz not null
);
create index request_lease_expiry on civic_issue.request_leases (operation, expires_at);

alter table civic_issue.request_budgets enable row level security;
alter table civic_issue.request_leases enable row level security;
revoke all on civic_issue.request_budgets, civic_issue.request_leases from public, anon, authenticated;

create function public.acquire_civic_request(actor uuid, operation_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  budget integer;
  parallel_total integer;
  parallel_account integer;
  lease_id uuid;
  instant timestamptz;
  window_at timestamptz;
  active_total integer;
  active_account integer;
begin
  select limits.quota, limits.total_limit, limits.account_limit
    into budget, parallel_total, parallel_account
  from (values
    ('photo-analysis', 8, 8, 1),
    ('location-search', 120, 32, 2),
    ('reverse-geocoding', 40, 24, 1),
    ('duplicate-lookup', 60, 24, 2),
    ('report-submit', 15, 12, 1),
    ('admin-assistant', 20, 8, 1),
    ('resolution-read', 120, 16, 4),
    ('resolution-submit', 15, 8, 1)
  ) limits(name, quota, total_limit, account_limit)
  where limits.name = operation_name;
  if budget is null or actor is null then raise invalid_parameter_value; end if;

  perform pg_advisory_xact_lock(hashtext('civiclens-request-budget'), hashtext(operation_name));
  instant := clock_timestamp();
  window_at := date_bin(interval '10 minutes', instant, timestamptz '2000-01-01 00:00:00+00');
  delete from civic_issue.request_leases
    where operation = operation_name and expires_at <= instant;
  delete from civic_issue.request_budgets
    where operation = operation_name and window_start < window_at;

  select count(*), count(*) filter (where actor_id = actor) into active_total, active_account
  from civic_issue.request_leases where operation = operation_name;
  if active_total >= parallel_total or active_account >= parallel_account then return null; end if;

  insert into civic_issue.request_budgets as allowance (operation, actor_id, window_start, used)
    values (operation_name, actor, window_at, 1)
  on conflict (operation, actor_id) do update set used = allowance.used + 1
    where allowance.used < budget;
  if not found then return null; end if;

  lease_id := gen_random_uuid();
  insert into civic_issue.request_leases (id, operation, actor_id, expires_at)
    values (lease_id, operation_name, actor, instant + interval '2 minutes');
  return lease_id;
end;
$$;

create function public.release_civic_request(lease uuid)
returns void language sql security definer set search_path = '' as $$
  delete from civic_issue.request_leases where id = lease;
$$;

revoke all on function public.acquire_civic_request(uuid, text), public.release_civic_request(uuid)
  from public, anon, authenticated;
grant execute on function public.acquire_civic_request(uuid, text), public.release_civic_request(uuid)
  to service_role;

commit;
