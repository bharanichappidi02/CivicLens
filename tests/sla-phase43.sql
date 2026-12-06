begin;
set local timezone = 'America/New_York';

do $$
declare
  staff uuid := gen_random_uuid();
  report uuid;
  ticket uuid;
  fallback_issue uuid;
  version_id bigint;
  verification_id bigint;
  anchor_time timestamptz := '2026-03-08 01:30:00-05';
  timeline jsonb;
begin
  insert into auth.users (id) values (staff);
  insert into public.admin_profiles (user_id) values (staff);
  perform set_config('request.jwt.claim.sub', staff::text, true);
  insert into civic_issue.sla_policies (version,effective_at,triage_hours,follow_up_hours,start_on_acknowledgement)
    values ('DEMO — synthetic SLA Phase 4.3 test',anchor_time-interval '1 hour',1,1,true)
    returning id into version_id;
  insert into civic_issue.sla_targets values
    (version_id,'low',2,3,4),(version_id,'medium',2,3,5),(version_id,'high',2,3,6);
  insert into civic_issue.sla_category_targets values (version_id,'pothole','high',1,2,3);
  insert into public.reports (reporter_id,category,description,location_text)
    values (staff,'pothole','Synthetic SLA test report','Synthetic test location') returning id into report;
  insert into civic_issue.issues (anchor_report_id,category,created_at)
    values (report,'pothole',anchor_time) returning id into ticket;
  perform civic_issue.record_sla_progress(ticket,anchor_time+interval '1 hour','high',false);
  if not exists (
    select 1 from civic_issue.sla_milestones m join civic_issue.sla_cycles c on c.id=m.cycle_id
    where c.issue_id=ticket and m.kind='verification'
      and m.due_at='2026-03-08 10:30:00+00'::timestamptz and c.assigned_at is null
  ) then raise exception 'Category deadline or UTC/DST conversion incorrect'; end if;
  select m.id into verification_id from civic_issue.sla_milestones m
    join civic_issue.sla_cycles c on c.id=m.cycle_id where c.issue_id=ticket and m.kind='verification';
  perform civic_issue.evaluate_sla_milestone(verification_id,'2026-03-08 10:30:00+00');
  if exists (select 1 from civic_issue.sla_escalations where milestone_id=verification_id) then
    raise exception 'Exact deadline must remain on time';
  end if;

  insert into public.reports (reporter_id,category,description,location_text)
    values (staff,'water_leakage','Synthetic fallback test report','Synthetic test location') returning id into report;
  insert into civic_issue.issues (anchor_report_id,category,created_at)
    values (report,'water_leakage',anchor_time) returning id into fallback_issue;
  perform civic_issue.record_sla_progress(fallback_issue,anchor_time+interval '1 hour','high',false);
  if not exists (
    select 1 from civic_issue.sla_milestones m join civic_issue.sla_cycles c on c.id=m.cycle_id
    where c.issue_id=fallback_issue and m.kind='verification'
      and m.due_at='2026-03-08 13:30:00+00'::timestamptz
  ) then raise exception 'Severity fallback deadline incorrect'; end if;
  if civic_issue.evaluate_due_slas(100) <> 4 or civic_issue.evaluate_due_slas(100) <> 0 then
    raise exception 'Unexpected first or repeated scheduler batch';
  end if;
  if (select count(*) from civic_issue.sla_escalations) <> 8 then raise exception 'Escalation count was not idempotent'; end if;
  if (select count(*) from civic_issue.sla_audit where issue_id=ticket and source='sla_escalations') <> 4 then
    raise exception 'Expected escalation audit history';
  end if;
  begin
    delete from civic_issue.sla_audit where issue_id=ticket;
    raise exception 'Audit mutation accepted';
  exception when object_not_in_prerequisite_state then null;
  end;
  begin
    update civic_issue.sla_escalations set detected_at=now() where milestone_id=verification_id;
    raise exception 'Escalation mutation accepted';
  exception when object_not_in_prerequisite_state then null;
  end;
  timeline := public.admin_sla_timeline(ticket);
  if timeline->>'follow_up' not like 'DRAFT — RTI-style%' or not exists (
    select 1 from jsonb_array_elements(timeline->'milestones') as m
    where m->>'kind'='verification' and m->>'state'='breached' and m->>'level'='2'
  ) then raise exception 'Missing draft or breached timeline'; end if;
  if has_function_privilege('anon','public.admin_sla_timeline(uuid)','execute')
    or has_function_privilege('authenticated','civic_issue.evaluate_due_slas(integer)','execute') then
    raise exception 'Unexpected SLA grants';
  end if;
  perform set_config('request.jwt.claim.sub','',true);
  begin
    perform public.admin_sla_timeline(ticket);
    raise exception 'Unauthorized timeline read accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
