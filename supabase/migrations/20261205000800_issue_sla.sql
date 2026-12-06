begin;

create table civic_issue.sla_policies (
  id bigint generated always as identity primary key,
  version text not null unique check (btrim(version) <> ''),
  effective_at timestamptz not null unique,
  triage_hours integer not null check (triage_hours between 1 and 8760),
  follow_up_hours integer not null check (follow_up_hours between 1 and 8760)
);

create table civic_issue.sla_targets (
  policy_id bigint not null references civic_issue.sla_policies (id),
  severity public.report_severity not null,
  acknowledgement_hours integer not null check (acknowledgement_hours between 1 and 8760),
  assignment_hours integer not null check (assignment_hours between acknowledgement_hours and 8760),
  resolution_hours integer not null check (resolution_hours between assignment_hours and 8760),
  primary key (policy_id, severity)
);

create table civic_issue.sla_cycles (
  id bigint generated always as identity primary key,
  issue_id uuid not null references civic_issue.issues (id),
  policy_id bigint not null references civic_issue.sla_policies (id),
  opened_at timestamptz not null,
  opened_by uuid references auth.users (id) on delete set null,
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users (id) on delete set null,
  severity public.report_severity,
  assigned_at timestamptz,
  eligible_at timestamptz,
  targets_snapshot jsonb not null,
  follow_up_hours integer not null,
  closed_at timestamptz
);
create unique index sla_one_active_cycle on civic_issue.sla_cycles (issue_id) where closed_at is null;

create table civic_issue.sla_milestones (
  id bigint generated always as identity primary key,
  cycle_id bigint not null references civic_issue.sla_cycles (id),
  kind text not null check (kind in ('triage', 'acknowledgement', 'assignment', 'verification')),
  due_at timestamptz not null,
  follow_up_at timestamptz not null check (follow_up_at > due_at),
  attained_at timestamptz,
  next_check_at timestamptz,
  unique (cycle_id, kind)
);
create index sla_due_work on civic_issue.sla_milestones (next_check_at) where next_check_at is not null;

create table civic_issue.sla_escalations (
  id bigint generated always as identity primary key,
  milestone_id bigint not null references civic_issue.sla_milestones (id),
  level smallint not null check (level in (1, 2)),
  threshold_at timestamptz not null,
  detected_at timestamptz not null default clock_timestamp(),
  unique (milestone_id, level)
);

create table civic_issue.sla_drafts (
  escalation_id bigint primary key references civic_issue.sla_escalations (id),
  body text not null,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  obsolete_at timestamptz
);

alter table civic_issue.sla_policies enable row level security;
alter table civic_issue.sla_targets enable row level security;
alter table civic_issue.sla_cycles enable row level security;
alter table civic_issue.sla_milestones enable row level security;
alter table civic_issue.sla_escalations enable row level security;
alter table civic_issue.sla_drafts enable row level security;
revoke all on all tables in schema civic_issue from public, anon, authenticated;

create function civic_issue.start_sla(target uuid, effective_time timestamptz)
returns bigint
language plpgsql set search_path = ''
as $$
declare
  policy civic_issue.sla_policies%rowtype;
  snapshot jsonb;
  cycle bigint;
  triage_due timestamptz;
begin
  perform 1 from civic_issue.issues where id = target and state not in ('verified', 'closed_unverified') for update;
  if not found then return null; end if;
  select c.id into cycle from civic_issue.sla_cycles c where c.issue_id = target and c.closed_at is null;
  if found then return cycle; end if;

  select p.* into policy from civic_issue.sla_policies p
    where p.effective_at <= effective_time order by p.effective_at desc limit 1;
  if not found then return null; end if;
  select jsonb_object_agg(t.severity, jsonb_build_object(
    'acknowledgement', t.acknowledgement_hours, 'assignment', t.assignment_hours, 'verification', t.resolution_hours
  )) into snapshot from civic_issue.sla_targets t where t.policy_id = policy.id
  having count(*) = 3;
  if snapshot is null then return null; end if;

  insert into civic_issue.sla_cycles (issue_id, policy_id, opened_at, opened_by, targets_snapshot, follow_up_hours)
    values (target, policy.id, effective_time, auth.uid(), snapshot, policy.follow_up_hours) returning id into cycle;
  triage_due := effective_time + make_interval(hours => policy.triage_hours);
  insert into civic_issue.sla_milestones (cycle_id, kind, due_at, follow_up_at, next_check_at)
    values (cycle, 'triage', triage_due, triage_due + make_interval(hours => policy.follow_up_hours), triage_due);
  return cycle;
end;
$$;

create function civic_issue.evaluate_sla_milestone(target bigint, effective_time timestamptz)
returns void
language plpgsql set search_path = ''
as $$
declare
  item record;
  threshold timestamptz;
  level_number smallint;
  event_id bigint;
begin
  select m.*, c.issue_id, c.closed_at into strict item from civic_issue.sla_milestones m
    join civic_issue.sla_cycles c on c.id = m.cycle_id where m.id = target;
  for level_number in 1..2 loop
    threshold := case when level_number = 1 then item.due_at else item.follow_up_at end;
    if threshold < effective_time and (item.attained_at is null or item.attained_at > threshold)
      and (item.closed_at is null or item.closed_at > threshold) then
      insert into civic_issue.sla_escalations (milestone_id, level, threshold_at)
        values (target, level_number, threshold) on conflict (milestone_id, level) do nothing returning id into event_id;
      if event_id is not null and item.attained_at is null and item.closed_at is null then
        insert into civic_issue.sla_drafts (escalation_id, body) values (
          event_id, format('Internal CivicLens draft. Issue %s missed its %s milestone at %s UTC. Review the issue and record the next action.',
          item.issue_id, item.kind, to_char(threshold at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
        );
      end if;
    end if;
  end loop;

  update civic_issue.sla_drafts d set obsolete_at = clock_timestamp()
    from civic_issue.sla_escalations e where e.id = d.escalation_id and e.milestone_id = target
    and d.obsolete_at is null and (item.attained_at is not null or item.closed_at is not null);
  update civic_issue.sla_milestones set next_check_at = case
    when item.attained_at is not null or item.closed_at is not null or effective_time > item.follow_up_at then null
    when effective_time > item.due_at then item.follow_up_at
    else item.due_at end
  where id = target;
end;
$$;

create function civic_issue.record_sla_progress(
  target uuid, effective_time timestamptz, confirmed_severity public.report_severity, assignment_confirmed boolean
)
returns void
language plpgsql set search_path = ''
as $$
declare
  cycle civic_issue.sla_cycles%rowtype;
  progress record;
begin
  perform 1 from civic_issue.issues where id = target for update;
  update civic_issue.sla_cycles c set
    severity = coalesce(c.severity, confirmed_severity),
    acknowledged_at = coalesce(c.acknowledged_at, case when confirmed_severity is not null then effective_time end),
    acknowledged_by = coalesce(c.acknowledged_by, case when c.acknowledged_at is null and confirmed_severity is not null then auth.uid() end),
    assigned_at = coalesce(c.assigned_at, case when assignment_confirmed then effective_time end)
  where c.issue_id = target and c.closed_at is null returning c.* into cycle;
  if not found then return; end if;

  update civic_issue.sla_milestones m set attained_at = cycle.acknowledged_at
    where m.cycle_id = cycle.id and m.kind = 'triage' and m.attained_at is null and cycle.acknowledged_at is not null
    returning m.id into progress;
  if found then perform civic_issue.evaluate_sla_milestone(progress.id, effective_time); end if;

  if cycle.eligible_at is null and cycle.acknowledged_at is not null and assignment_confirmed then
    update civic_issue.sla_cycles set eligible_at = effective_time where id = cycle.id;
    insert into civic_issue.sla_milestones (cycle_id, kind, due_at, follow_up_at, attained_at, next_check_at)
    select cycle.id, entry.key, deadline.due_at, deadline.due_at + make_interval(hours => cycle.follow_up_hours),
      case entry.key when 'acknowledgement' then cycle.acknowledged_at when 'assignment' then cycle.assigned_at end,
      case when entry.key = 'verification' then deadline.due_at end
    from jsonb_each_text(cycle.targets_snapshot->(cycle.severity::text)) entry
    cross join lateral (select effective_time + make_interval(hours => entry.value::integer) as due_at) deadline;
  end if;
end;
$$;

create function civic_issue.evaluate_due_slas(batch_size integer default 100)
returns integer
language plpgsql set search_path = ''
as $$
declare
  effective_time timestamptz := clock_timestamp();
  issue record;
  item record;
  processed integer := 0;
begin
  if batch_size is null or batch_size not between 1 and 500 then raise exception 'Invalid SLA batch size'; end if;
  for issue in
    select i.id from civic_issue.issues i
    join civic_issue.sla_cycles c on c.issue_id = i.id and c.closed_at is null
    join lateral (
      select min(m.next_check_at) as due from civic_issue.sla_milestones m
      where m.cycle_id = c.id and m.next_check_at < effective_time
    ) pending on pending.due is not null
    order by pending.due, i.id limit batch_size for update of i skip locked
  loop
    for item in select m.id from civic_issue.sla_milestones m
      join civic_issue.sla_cycles c on c.id = m.cycle_id
      where c.issue_id = issue.id and c.closed_at is null and m.next_check_at < effective_time
    loop
      perform civic_issue.evaluate_sla_milestone(item.id, effective_time);
      processed := processed + 1;
    end loop;
  end loop;
  return processed;
end;
$$;

revoke execute on all functions in schema civic_issue from public, anon, authenticated;

commit;
