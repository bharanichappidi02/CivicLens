begin;

create function civic_issue.start_routed_issue_sla()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  routed boolean;
begin
  if civic_issue.start_sla(new.id, new.created_at) is not null then
    select r.decision = 'assigned' into routed from civic_issue.issue_routing r where r.issue_id = new.id order by r.id desc limit 1;
    perform civic_issue.record_sla_progress(new.id, new.created_at, null, coalesce(routed, false));
  end if;
  return new;
end;
$$;

create trigger start_routed_issue_sla after insert on civic_issue.issues
  for each row execute function civic_issue.start_routed_issue_sla();

create function civic_issue.record_sla_routing()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.decision = 'assigned' then
    perform civic_issue.record_sla_progress(new.issue_id, new.evaluated_at, null, true);
  end if;
  return new;
end;
$$;

create trigger record_sla_routing after insert on civic_issue.issue_routing
  for each row execute function civic_issue.record_sla_routing();

create function public.admin_acknowledge_issue(target_issue uuid, confirmed_severity public.report_severity)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  routed boolean;
  previous_severity public.report_severity;
  issue_state text;
begin
  perform 1 from public.admin_profiles where user_id = auth.uid() for key share;
  if not found then raise insufficient_privilege; end if;
  if confirmed_severity is null then raise exception 'Confirmed severity required' using errcode = '22023'; end if;
  select i.state into issue_state from civic_issue.issues i where i.id = target_issue for update;
  if issue_state is null or issue_state not in ('new', 'triaged', 'assigned') then
    raise exception 'Issue is unavailable for acknowledgement' using errcode = '22023';
  end if;
  select c.severity into previous_severity from civic_issue.sla_cycles c where c.issue_id = target_issue and c.closed_at is null;
  if not found then raise exception 'No SLA policy covers this issue' using errcode = '22023'; end if;
  if previous_severity is not null and previous_severity <> confirmed_severity then
    raise exception 'Severity was already confirmed' using errcode = '22023';
  end if;
  select r.decision = 'assigned' into routed from civic_issue.issue_routing r where r.issue_id = target_issue order by r.id desc limit 1;
  perform civic_issue.record_sla_progress(target_issue, clock_timestamp(), confirmed_severity, coalesce(routed, false));
  if issue_state = 'new' then update civic_issue.issues set state = 'triaged' where id = target_issue; end if;
end;
$$;

create function public.admin_get_issue_sla(target_issue uuid)
returns table (kind text, due_at timestamptz, attained_at timestamptz, breached boolean, severity public.report_severity)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  return query select m.kind, m.due_at, m.attained_at,
    exists (select 1 from civic_issue.sla_escalations e where e.milestone_id = m.id), c.severity
  from civic_issue.sla_cycles c join civic_issue.sla_milestones m on m.cycle_id = c.id
  where c.issue_id = target_issue and c.closed_at is null order by m.due_at, m.id;
end;
$$;

create function public.admin_get_issue_drafts(target_issue uuid)
returns table (id text, body text, detected_at timestamptz, status text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_civic_admin() then raise insufficient_privilege; end if;
  return query select e.id::text, d.body, e.detected_at,
    case when d.obsolete_at is not null then 'obsolete' when d.reviewed_at is not null then 'reviewed' else 'pending' end
  from civic_issue.sla_cycles c join civic_issue.sla_milestones m on m.cycle_id = c.id
  join civic_issue.sla_escalations e on e.milestone_id = m.id join civic_issue.sla_drafts d on d.escalation_id = e.id
  where c.issue_id = target_issue order by e.id desc limit 30;
end;
$$;

create function public.admin_review_issue_draft(target_issue uuid, draft_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.admin_profiles where user_id = auth.uid() for key share;
  if not found then raise insufficient_privilege; end if;
  perform 1 from civic_issue.issues i where i.id = target_issue for update;
  if not found then raise exception 'Issue not found' using errcode = 'P0002'; end if;
  update civic_issue.sla_drafts d set reviewed_by = auth.uid(), reviewed_at = clock_timestamp()
  from civic_issue.sla_escalations e join civic_issue.sla_milestones m on m.id = e.milestone_id
  join civic_issue.sla_cycles c on c.id = m.cycle_id
  where d.escalation_id = draft_id and e.id = d.escalation_id and c.issue_id = target_issue
    and d.obsolete_at is null and d.reviewed_at is null;
end;
$$;

revoke execute on all functions in schema civic_issue from public, anon, authenticated;
revoke all on function public.admin_acknowledge_issue(uuid, public.report_severity) from public, anon, authenticated;
revoke all on function public.admin_get_issue_sla(uuid) from public, anon, authenticated;
revoke all on function public.admin_get_issue_drafts(uuid) from public, anon, authenticated;
revoke all on function public.admin_review_issue_draft(uuid, bigint) from public, anon, authenticated;
grant execute on function public.admin_acknowledge_issue(uuid, public.report_severity) to authenticated;
grant execute on function public.admin_get_issue_sla(uuid) to authenticated;
grant execute on function public.admin_get_issue_drafts(uuid) to authenticated;
grant execute on function public.admin_review_issue_draft(uuid, bigint) to authenticated;

commit;
