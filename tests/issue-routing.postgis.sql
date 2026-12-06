-- Run after replaying the migrations on a disposable Supabase database.
begin;

do $$
declare
  reporter uuid := gen_random_uuid();
  source_set uuid;
  demo_set uuid;
  department uuid;
  report uuid;
  issue uuid;
  nearby_report uuid;
  distant_report uuid;
  hole_report uuid;
  hole_issue uuid;
  boundary_probe uuid;
  probe extensions.geometry;
  category public.report_category;
  candidate_department uuid;
  west_ward uuid;
  east_ward uuid;
  routing_id text;
  observed text;
  reporting_month date := (date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '1 month')::date;
begin
  insert into auth.users (id) values (reporter);
  insert into public.admin_profiles (user_id) values (reporter);
  perform set_config('request.jwt.claim.sub', reporter::text, true);
  insert into civic_issue.sla_policies (version, effective_at, triage_hours, follow_up_hours)
    values ('synthetic routing policy', now() - interval '1 day', 24, 24);
  insert into civic_issue.sla_targets
    select p.id, target.severity::public.report_severity, target.ack, target.assignment, target.resolution
    from civic_issue.sla_policies p cross join (values
      ('low', 24, 72, 336), ('medium', 8, 24, 168), ('high', 2, 6, 48)
    ) target(severity, ack, assignment, resolution) where p.version = 'synthetic routing policy';
  insert into civic_issue.ward_boundary_sets (source_url, artifact_sha256, license_reference, effective_date)
    values ('https://example.invalid/synthetic-wards', repeat('a', 64), 'Synthetic fixture', current_date - 1)
    returning id into source_set;
  if civic_issue.import_ward_features(source_set, '{
    "type":"FeatureCollection",
    "features":[
      {"type":"Feature","properties":{"corporation_code":"test","ward_number":"1","name":"West"},
       "geometry":{"type":"Polygon","coordinates":[[[77,12],[78,12],[78,13],[77,13],[77,12]]]}},
      {"type":"Feature","properties":{"corporation_code":"test","ward_number":"2","name":"East"},
       "geometry":{"type":"Polygon","coordinates":[[[78,12],[79,12],[79,13],[78,13],[78,12]]]}},
      {"type":"Feature","properties":{"corporation_code":"test","ward_number":"3","name":"Island"},
       "geometry":{"type":"MultiPolygon","coordinates":[
         [[[79.1,12],[80,12],[80,13],[79.1,13],[79.1,12]],[[79.4,12.4],[79.4,12.6],[79.6,12.6],[79.6,12.4],[79.4,12.4]]]
       ]}}
    ]
  }'::jsonb) <> 3 then raise exception 'Expected three imported wards'; end if;
  update civic_issue.ward_boundary_sets set active = true, approved_at = now() where id = source_set;
  insert into civic_issue.departments (name, active, verified_at)
    values ('Synthetic road maintenance', true, now()) returning id into department;
  insert into civic_issue.routing_rules (boundary_set_id, category, department_id, approved_at)
    values (source_set, 'pothole', department, now());

  insert into public.reports (reporter_id, category, description, location_text, latitude, longitude)
    values (reporter, 'pothole', 'Synthetic pothole report', 'Synthetic street', 12.5, 77.5) returning id into report;
  insert into civic_issue.issues (anchor_report_id, category) values (report, 'pothole') returning id into issue;
  select r.decision into observed from civic_issue.issue_routing r where r.issue_id = issue order by id desc limit 1;
  if observed is distinct from 'ward_unverified' then raise exception 'Expected manual ward triage, got %', observed; end if;
  perform public.admin_acknowledge_issue(issue, 'high');
  if (select count(*) from public.admin_get_issue_sla(issue)) <> 1 then
    raise exception 'Unverified routing must leave only the triage milestone';
  end if;

  insert into public.reports (reporter_id, category, description, location_text, latitude, longitude)
    values (reporter, 'pothole', 'Nearby synthetic pothole', 'Synthetic street', 12.5005, 77.5) returning id into nearby_report;
  insert into public.reports (reporter_id, category, description, location_text, latitude, longitude)
    values (reporter, 'pothole', 'Distant synthetic pothole', 'Distant street', 12.51, 77.5) returning id into distant_report;
  if not exists (select 1 from public.admin_suggest_report_issues(nearby_report) s
    where s.issue_id = issue and s.distance_meters between 50 and 65) then
    raise exception 'Expected nearby issue suggestion with distance in metres';
  end if;
  if exists (select 1 from public.admin_suggest_report_issues(distant_report)) then
    raise exception 'Distant issue must stay outside the suggestion radius';
  end if;
  update civic_issue.matching_policy set radius_meters = 50;
  if exists (select 1 from public.admin_suggest_report_issues(nearby_report)) then
    raise exception 'The same point must fall outside the 50 m policy';
  end if;
  update civic_issue.matching_policy set radius_meters = 100;
  probe := extensions.st_project(
    extensions.st_setsrid(extensions.st_makepoint(77.5, 12.5), 4326)::extensions.geography,
    99.99::double precision, 0::double precision
  )::extensions.geometry;
  insert into public.reports (reporter_id, category, description, location_text, latitude, longitude)
    values (reporter, 'pothole', 'Synthetic boundary probe', 'Fixture street', extensions.st_y(probe), extensions.st_x(probe))
    returning id into boundary_probe;
  if not exists (select 1 from public.admin_suggest_report_issues(boundary_probe) where distance_meters = 100) then
    raise exception 'A point just inside the cutoff must match even when display distance rounds to 100';
  end if;
  probe := extensions.st_project(
    extensions.st_setsrid(extensions.st_makepoint(77.5, 12.5), 4326)::extensions.geography,
    100.01::double precision, 0::double precision
  )::extensions.geometry;
  update public.reports set latitude = extensions.st_y(probe), longitude = extensions.st_x(probe) where id = boundary_probe;
  if exists (select 1 from public.admin_suggest_report_issues(boundary_probe)) then
    raise exception 'A point just outside the cutoff must be excluded before display rounding';
  end if;
  update public.reports set latitude = 12.5, longitude = 77.5, category = 'water_leakage' where id = boundary_probe;
  if exists (select 1 from public.admin_suggest_report_issues(boundary_probe)) then
    raise exception 'A colocated but different category must be excluded';
  end if;
  update public.reports set latitude = null, longitude = null, category = 'pothole' where id = boundary_probe;
  if exists (select 1 from public.admin_suggest_report_issues(boundary_probe)) then
    raise exception 'Missing coordinates must produce no suggestion';
  end if;
  update public.reports set location_accuracy_meters = 101 where id = nearby_report;
  if exists (select 1 from public.admin_suggest_report_issues(nearby_report)) then
    raise exception 'Known low-confidence coordinates must not generate a suggestion';
  end if;
  update public.reports set location_accuracy_meters = 100 where id = nearby_report;
  if not exists (select 1 from public.admin_suggest_report_issues(nearby_report)) then
    raise exception 'Accuracy equal to the policy radius should remain eligible';
  end if;
  -- Simulate a legacy terminal row for the clustering regression.
  alter table civic_issue.issues disable trigger require_evidence_to_close;
  update civic_issue.issues set state = 'closed_unverified' where id = issue;
  alter table civic_issue.issues enable trigger require_evidence_to_close;
  if exists (select 1 from public.admin_suggest_report_issues(nearby_report)) then
    raise exception 'Closed issues must not be suggested';
  end if;
  update civic_issue.issues set state = 'triaged' where id = issue;
  perform public.admin_issue_triage_decision(nearby_report, issue, 'reject', 'Different asset');
  if exists (select 1 from public.admin_suggest_report_issues(nearby_report)) then
    raise exception 'A rejected suggestion must stay hidden';
  end if;

  update civic_issue.wards set routing_verified_at = now() where boundary_set_id = source_set;
  select id into west_ward from civic_issue.wards where boundary_set_id = source_set and ward_number = '1';
  select id into east_ward from civic_issue.wards where boundary_set_id = source_set and ward_number = '2';
  if (select overlapping_pairs from civic_issue.inspect_ward_boundaries(source_set)) <> 0 then
    raise exception 'Shared edges are not area overlaps';
  end if;
  begin
    insert into civic_issue.wards (boundary_set_id, corporation_code, ward_number, name, boundary)
    values (source_set, 'test', 'invalid', 'Synthetic invalid', extensions.st_geomfromtext(
      'MULTIPOLYGON(((77 12,78 13,77 13,78 12,77 12)))',4326));
    raise exception 'Invalid geometry was accepted';
  exception when check_violation then null;
  end;
  insert into civic_issue.wards (boundary_set_id, corporation_code, ward_number, name, boundary)
    values (source_set, 'test', 'overlap', 'Synthetic overlap', extensions.st_geomfromtext(
      'MULTIPOLYGON(((77.4 12.4,77.6 12.4,77.6 12.6,77.4 12.6,77.4 12.4)))',4326));
  if (select overlapping_pairs from civic_issue.inspect_ward_boundaries(source_set)) <> 1 then
    raise exception 'Expected one overlapping pair';
  end if;
  perform civic_issue.evaluate_routing(issue);
  select r.decision into observed from civic_issue.issue_routing r where r.issue_id = issue order by id desc limit 1;
  if observed is distinct from 'ambiguous_ward' then raise exception 'Overlap must require manual triage'; end if;
  delete from civic_issue.wards where boundary_set_id = source_set and ward_number = 'overlap';

  for category in select unnest(enum_range(null::public.report_category)) loop
    if category = 'pothole' then continue; end if;
    insert into civic_issue.departments (name, active, verified_at)
      values ('Demonstration ' || category::text, true, now()) returning id into candidate_department;
    insert into civic_issue.routing_rules (boundary_set_id, category, department_id, approved_at)
      values (source_set, category, candidate_department, now());
    insert into public.reports (reporter_id, category, description, location_text, latitude, longitude)
      values (reporter, category, 'Synthetic category routing', 'Test site', 12.5, 79.2) returning id into report;
    insert into civic_issue.issues (anchor_report_id, category) values (report, category) returning id into hole_issue;
    if not exists (select 1 from civic_issue.issue_routing r where r.issue_id = hole_issue
      and r.department_id = candidate_department and r.decision = 'assigned') then
      raise exception 'No matching department for %', category;
    end if;
  end loop;
  insert into public.reports (reporter_id,category,description,location_text)
    values (reporter,'pothole','Synthetic missing coordinates','Test site') returning id into report;
  insert into civic_issue.issues (anchor_report_id,category) values (report,'pothole') returning id into hole_issue;
  if not exists (select 1 from civic_issue.issue_routing r where r.issue_id = hole_issue and r.decision = 'unlocated') then
    raise exception 'Expected unlocated routing status';
  end if;
  perform civic_issue.evaluate_routing(issue);
  select r.decision into observed from civic_issue.issue_routing r where r.issue_id = issue order by id desc limit 1;
  if observed is distinct from 'assigned' then raise exception 'Expected assignment, got %', observed; end if;
  if (select count(*) from public.admin_get_issue_sla(issue)) <> 4 then
    raise exception 'Confirmed routing did not start rated SLA deadlines';
  end if;
  select r.id::text into routing_id from civic_issue.issue_routing r where r.issue_id = issue order by id desc limit 1;
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.admin_correct_issue_routing(issue,routing_id,east_ward,department,'Unauthorized probe');
    raise exception 'Unauthorized correction was accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', reporter::text, true);
  perform public.admin_correct_issue_routing(issue,routing_id,east_ward,department,'Synthetic ward correction');
  if not exists (select 1 from civic_issue.issue_routing r where r.issue_id=issue and r.ward_id=east_ward
    and r.actor_id=reporter and r.correction_reason='Synthetic ward correction' and r.replaces_routing_id::text=routing_id) then
    raise exception 'Expected audited correction';
  end if;
  if public.admin_issue_routing_details(issue) #>> '{history,0,reason}' is distinct from 'Synthetic ward correction' then
    raise exception 'Expected correction in the admin history';
  end if;
  begin
    perform public.admin_correct_issue_routing(issue,routing_id,west_ward,department,'Stale update');
    raise exception 'Stale correction was accepted';
  exception when serialization_failure then null;
  end;

  update civic_issue.departments set active = false where id = department;
  perform civic_issue.evaluate_routing(issue);
  select r.decision into observed from civic_issue.issue_routing r where r.issue_id = issue order by id desc limit 1;
  if observed is distinct from 'department_unverified' then raise exception 'Expected unverified department, got %', observed; end if;
  update civic_issue.departments set active = true where id = department;

  insert into civic_issue.routing_rules (boundary_set_id, category, department_id, approved_at)
    values (source_set, 'pothole', department, now());
  perform civic_issue.evaluate_routing(issue);
  select r.decision into observed from civic_issue.issue_routing r where r.issue_id = issue order by id desc limit 1;
  if observed is distinct from 'rule_conflict' then raise exception 'Expected rule conflict, got %', observed; end if;

  insert into public.reports (reporter_id, category, description, location_text, latitude, longitude)
    values (reporter, 'pothole', 'Synthetic edge report', 'Synthetic border', 12.5, 78) returning id into report;
  insert into civic_issue.issues (anchor_report_id, category) values (report, 'pothole') returning id into issue;
  select r.decision into observed from civic_issue.issue_routing r where r.issue_id = issue order by id desc limit 1;
  if observed is distinct from 'ambiguous_ward' then raise exception 'Expected boundary ambiguity, got %', observed; end if;

  insert into public.reports (reporter_id, category, description, location_text, latitude, longitude)
    values (reporter, 'pothole', 'Synthetic exclusion area', 'Ward polygon hole', 12.5, 79.5) returning id into hole_report;
  insert into civic_issue.issues (anchor_report_id, category) values (hole_report, 'pothole') returning id into hole_issue;
  select r.decision into observed from civic_issue.issue_routing r where r.issue_id = hole_issue order by id desc limit 1;
  if observed is distinct from 'outside_coverage' then raise exception 'A point in a ward hole must stay unassigned, got %', observed; end if;

  if has_function_privilege('anon', 'public.admin_suggest_report_issues(uuid)', 'execute')
    or not has_function_privilege('anon', 'public.get_public_ward_snapshot()', 'execute') then
    raise exception 'Unexpected grants for anonymous spatial or aggregate reads';
  end if;

  insert into civic_issue.live_ward_publication values (true, now());
  update civic_issue.ward_boundary_sets set effective_date = reporting_month, public_reuse_approved_at = now(),
    public_attribution = 'Synthetic ward boundaries' where id = source_set;
  update civic_issue.wards set routing_verified_at = reporting_month::timestamp at time zone 'Asia/Kolkata'
    where boundary_set_id = source_set;
  update civic_issue.issues set created_at = reporting_month::timestamp at time zone 'Asia/Kolkata'
    where anchor_report_id in (select id from public.reports where reporter_id = reporter);
  update civic_issue.issue_routing set evaluated_at = reporting_month::timestamp at time zone 'Asia/Kolkata'
    where issue_id in (select i.id from civic_issue.issues i join public.reports r on r.id = i.anchor_report_id where r.reporter_id = reporter);
  perform civic_issue.prepare_ward_release(reporting_month, source_set);
  if public.get_public_ward_snapshot() is not null then raise exception 'Draft snapshot was visible'; end if;
  perform civic_issue.publish_ward_release(reporting_month);
  if (public.get_public_ward_snapshot() #>> '{wards,0,issue_volume}') is distinct from 'suppressed' then
    raise exception 'Expected suppressed ward';
  end if;
  if (public.get_public_ward_snapshot() #>> '{wards,1,issue_volume}') is distinct from 'zero' then
    raise exception 'Expected empty covered ward';
  end if;

  insert into civic_issue.ward_boundary_sets
    (source_url,artifact_sha256,license_reference,effective_date,published_on,coverage_description,demonstration)
    values ('https://example.invalid/demo',repeat('b',64),'Synthetic fixture',current_date,current_date,
      'Non-official test polygons',true) returning id into demo_set;
  insert into civic_issue.wards (boundary_set_id,corporation_code,ward_number,name,boundary)
    select demo_set,corporation_code,ward_number,name,boundary from civic_issue.wards where boundary_set_id=source_set;
  begin
    perform civic_issue.approve_ward_boundaries(demo_set,3,70,10,75,20);
    raise exception 'Wrong extent was accepted';
  exception when raise_exception then
    if sqlerrm = 'Wrong extent was accepted' then raise; end if;
  end;
  perform civic_issue.approve_ward_boundaries(demo_set,3,77,12,80,13);
  begin
    update civic_issue.ward_boundary_sets set public_reuse_approved_at=now(), public_attribution='Synthetic' where id=demo_set;
    raise exception 'Demonstration polygons were marked publishable';
  exception when check_violation then null;
  end;
end;
$$;

rollback;
