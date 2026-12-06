-- Run on a disposable database or isolated staging with no active impact publication.
begin;
do $$
declare
  citizen uuid := gen_random_uuid();
  submitter uuid := gen_random_uuid();
  reviewer uuid := gen_random_uuid();
  boundary_set uuid;
  ward uuid;
  small_ward uuid;
  report uuid;
  issue uuid;
  cycle bigint;
  policy bigint;
  category public.report_category;
  point_lon double precision;
  point_lat double precision := 12.5051;
  opened timestamptz := '2025-01-04 00:00:00+00';
  impact jsonb;
  heatmap jsonb;
begin
  begin
    perform civic_issue.prepare_impact_release('2025-01-01');
    raise exception 'Draft production bypassed approval';
  exception when raise_exception then
    if SQLERRM <> 'Public impact publication is disabled' then raise; end if;
  end;
  insert into civic_issue.live_ward_publication values (true, '2025-01-01');
  insert into auth.users(id) values (citizen), (submitter), (reviewer);
  insert into civic_issue.sla_policies(version, effective_at, triage_hours, follow_up_hours)
    values ('Synthetic impact test policy', '2025-01-01', 12, 24) returning id into policy;
  insert into civic_issue.ward_boundary_sets
    (source_url, artifact_sha256, license_reference, effective_date, approved_at, public_reuse_approved_at, public_attribution)
    values ('https://example.invalid/synthetic-impact-test', repeat('d',64), 'Synthetic test fixture', '2024-01-01',
      '2024-01-01', '2024-01-01', 'Synthetic test fixture') returning id into boundary_set;
  insert into civic_issue.wards(boundary_set_id, corporation_code, ward_number, name, boundary, routing_verified_at)
    values (boundary_set, 'fixture', '1', 'Synthetic major ward',
      extensions.st_multi(extensions.st_makeenvelope(77.49,12.49,77.53,12.53,4326)), '2024-01-01') returning id into ward;
  insert into civic_issue.wards(boundary_set_id, corporation_code, ward_number, name, boundary, routing_verified_at)
    values (boundary_set, 'fixture', '2', 'Synthetic small ward',
      extensions.st_multi(extensions.st_makeenvelope(77.59,12.49,77.63,12.53,4326)), '2024-01-01') returning id into small_ward;

  for sample in 1..19 loop
    category := case when sample between 6 and 10 then 'water_leakage' else 'pothole' end;
    point_lon := case when sample between 11 and 14 then 77.6051 else 77.5051 end;
    if sample = 15 then opened := '2025-02-04 00:00:00+00'; end if;
    insert into public.reports(reporter_id, category, description, location_text, latitude, longitude, created_at)
      values (citizen, category, 'PRIVATE_PHASE45_DESCRIPTION', 'PRIVATE_PHASE45_ADDRESS', point_lat, point_lon, opened)
      returning id into report;
    insert into civic_issue.issues(anchor_report_id, category, created_at)
      values (report, category, opened) returning id into issue;
    insert into civic_issue.issue_routing(issue_id, boundary_set_id, ward_id, decision, evaluated_at)
      values (issue, boundary_set, case when sample between 11 and 14 then small_ward else ward end, 'rule_missing', opened + interval '1 hour');
    if sample <= 10 then
      insert into civic_issue.sla_cycles(issue_id,policy_id,opened_at,targets_snapshot,follow_up_hours)
        values (issue, policy, opened, '{}'::jsonb, 24) returning id into cycle;
      insert into civic_issue.sla_milestones(cycle_id,kind,due_at,follow_up_at,attained_at)
        values (cycle, 'verification', opened + interval '3 days', opened + interval '4 days',
          case when sample <= 5 then opened + interval '2 days' end);
    end if;
    if sample <= 5 then
      insert into civic_issue.resolution_attempts
        (id, issue_id, before_report_id, before_path, after_path, before_sha256, after_sha256, details, submitted_by,
         submitted_at, previous_state, verdict, review_note, reviewed_by, reviewed_at)
        values (gen_random_uuid(), issue, report, 'PRIVATE_BEFORE', 'PRIVATE_AFTER_' || sample, repeat('a',64),
          lpad(sample::text,64,'b'), 'PRIVATE_RESOLUTION_DETAIL', submitter, opened + interval '1 day',
          'in_progress', 'verified', 'PRIVATE_REVIEW_NOTE', reviewer, opened + interval '2 days');
    end if;
  end loop;
  -- A second submission attached to an existing issue must never add to density.
  insert into public.reports(reporter_id, category, description, location_text, latitude, longitude, created_at)
    values (citizen, 'pothole', 'PRIVATE_DUPLICATE', 'PRIVATE_ADDRESS', point_lat, point_lon, opened) returning id into report;
  insert into civic_issue.report_links(report_id,issue_id,reason) values (report,issue,'Synthetic duplicate');
  perform civic_issue.prepare_impact_release('2025-01-01', boundary_set);
  perform civic_issue.prepare_impact_release('2025-02-01');
  if public.get_public_ward_impact() is not null
    or public.get_public_issue_heatmap('2025-01-01','2025-02-01','pothole')->>'month_count' <> '0' then
    raise exception 'Drafts were visible';
  end if;
  perform civic_issue.publish_ward_release('2025-01-01');
  perform civic_issue.publish_impact_heatmap('2025-01-01');
  perform civic_issue.publish_impact_heatmap('2025-02-01');

  impact := public.get_public_ward_impact();
  if (impact->'wards'->0) is null
    or not (impact->'wards'->0 @> '{"issue_volume":"10–19","resolved_volume":"5–9","open_volume":"5–9",
      "resolution_time":"1–6 days","sla_breach_rate":"50–74%","recurring_categories":["pothole","water_leakage"]}'::jsonb)
    or not (impact->'wards'->1 @> '{"issue_volume":"suppressed","open_volume":null,"resolved_volume":null,
      "resolution_time":null,"sla_breach_rate":null,"recurring_categories":[]}'::jsonb) then
    raise exception 'Ward metric calculation or suppression was incorrect';
  end if;
  heatmap := public.get_public_issue_heatmap('2025-01-01','2025-01-01','pothole');
  if heatmap is distinct from '{"month_count":1,"cells":[{"month":"2025-01-01","x":3875,"y":625,"volume":"5–9"}]}'::jsonb
    or public.get_public_issue_heatmap('2025-02-01','2025-02-01','water_leakage')->'cells' <> '[]'::jsonb
    or jsonb_array_length(public.get_public_issue_heatmap('2025-01-01','2025-02-01','pothole')->'cells') <> 2
    or impact::text like '%PRIVATE_%' or heatmap::text like '%77.5051%' or heatmap::text like '%12.5051%' then
    raise exception 'Heatmap date filtering, masking or projection was incorrect';
  end if;
  begin
    update civic_issue.heatmap_cells set volume = '50+' where month_start = '2025-01-01';
    raise exception 'Published cells were mutable';
  exception when raise_exception then
    if SQLERRM <> 'Published heatmap cells are immutable' then raise; end if;
  end;
  update civic_issue.heatmap_releases set withdrawn_at = clock_timestamp() where month_start = '2025-01-01';
  if public.get_public_issue_heatmap('2025-01-01','2025-01-01','pothole') <> '{"month_count":0,"cells":[]}'::jsonb then
    raise exception 'Withdrawn cells were visible';
  end if;
end;
$$;
rollback;
