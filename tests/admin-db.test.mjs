import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";

const citizen = "11111111-1111-4111-8111-111111111111";
const admin = "22222222-2222-4222-8222-222222222222";
const reviewer = "33333333-3333-4333-8333-333333333333";
const image = citizen + "/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.jpg";
const unattached = citizen + "/bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb.jpg";
const denied = { code: "42501" };

test("admin access, citizen reporting, private media, status updates and live counts", async (t) => {
  const db = new PGlite({ extensions: { postgis } });
  t.after(() => db.close());
  await db.exec(await readFile(new URL("./supabase-fixture.sql", import.meta.url), "utf8"));
  await db.query("insert into auth.users values ($1), ($2), ($3)", [citizen, admin, reviewer]);
  const migrations = new URL("../supabase/migrations/", import.meta.url);
  const filenames = (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of filenames) {
    if (name.includes("_admin_management")) {
      await db.query("insert into public.reports (reporter_id, category, description, location_text, created_at) values ($1, 'water_leakage', 'Historical leak report', 'Old town', '2020-01-01')", [admin]);
    }
    await db.exec(await readFile(new URL(name, migrations), "utf8"));
  }
  await db.exec(await readFile(new URL("./issue-routing.postgis.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./sla-phase43.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./public-impact.sql", import.meta.url), "utf8"));
  async function asUser(id, role = "authenticated") {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec("set role " + role);
  }
  const rows = async (sql, params) => (await db.query(sql, params)).rows;
  const metrics = async () => (await rows("select public.admin_report_metrics(current_date, current_date + 1) as result"))[0].result;
  await asUser("", "anon");
  await assert.rejects(db.query("select public.acquire_civic_request(null, 'photo-analysis')"), denied);
  await assert.rejects(db.query("select * from public.report_duplicate_candidates"), denied);
  await assert.rejects(db.query("select public.has_nearby_report('pothole', 19.07, 72.87)"), denied);
  await assert.rejects(db.query("select public.submit_trusted_report(null, '{}')"), denied);
  await assert.rejects(db.query("select public.is_civic_admin()"), denied);
  assert.deepEqual(await rows("select public.get_public_ward_snapshot() as snapshot"), [{ snapshot: null }]);
  await assert.rejects(db.query("select * from civic_issue.ward_release_rows"), denied);
  await assert.rejects(db.query("select * from civic_issue.heatmap_cells"), denied);
  await assert.rejects(db.query("select civic_issue.prepare_impact_release('2025-01-01')"), denied);
  assert.deepEqual(await rows("select public.get_public_issue_heatmap('2025-01-01','2025-02-01','pothole') as heatmap"),
    [{ heatmap: { month_count: 0, cells: [] } }]);
  for (const [first, last] of [["2025-01-02", "2025-02-01"], ["2025-02-01", "2025-01-01"],
    ["2025-01-01", "2026-01-01"], ["-infinity", "2026-01-01"]]) {
    await assert.rejects(db.query("select public.get_public_issue_heatmap($1,$2,'pothole')", [first, last]), { code: "22023" });
  }
  await asUser(citizen);
  await assert.rejects(db.query("select public.acquire_civic_request(auth.uid(), 'photo-analysis')"), denied);
  await assert.rejects(db.query("select public.release_civic_request(null)"), denied);
  await assert.rejects(db.query(`insert into public.reports (category, description, location_text)
    values ('pothole', 'Direct insert bypass test', 'Fixture street')`), denied);
  await assert.rejects(db.query("select * from public.report_duplicate_candidates"), denied);
  await assert.rejects(db.query("select public.has_nearby_report('pothole', 19.07, 72.87)"), denied);
  await assert.rejects(db.query("select * from public.find_possible_report_duplicates('pothole', 19.07, 72.87)"), denied);
  await assert.rejects(db.query("select public.submit_trusted_report(auth.uid(), '{}')"), denied);
  for (const [column, value] of [
    ["analysis_status", "'completed'"], ["ai_findings", "'{}'"],
    ["analysis_receipt", "'forged'"], ["analysis_validated_at", "now()"],
  ]) {
    await assert.rejects(db.query(`insert into public.reports
      (category, description, location_text, ${column})
      values ('pothole', 'Forged analysis attempt', 'Fixture street', ${value})`), denied);
  }
  assert.deepEqual(await rows("select public.is_civic_admin()"), [{ is_civic_admin: false }]);
  await assert.rejects(db.query("select public.admin_link_report_issue(null, null, 'Denied')"), denied);
  await assert.rejects(db.query("select public.admin_get_issue_resolutions(null)"), denied);
  await assert.rejects(db.query("select public.admin_get_issue_sla(null)"), denied);
  await assert.rejects(db.query("select public.admin_issue_triage(null)"), denied);
  await assert.rejects(db.query("select public.admin_issue_triage_decision(null, null, 'unlink', 'Denied')"), denied);
  await assert.rejects(db.query("insert into public.admin_profiles (user_id) values (auth.uid())"), denied);
  await assert.rejects(db.query("select public.admin_report_metrics()"), denied);
  await assert.rejects(db.query("select public.admin_get_report_issue(null)"), denied);
  await assert.rejects(db.query("select public.admin_link_report_issue(null, null, 'Denied')"), denied);
  await assert.rejects(db.query("insert into storage.objects values ('report-images', $1, auth.uid())", [image]), denied);
  await assert.rejects(db.query(`insert into public.reports (category, description, location_text, image_path)
    values ('pothole', 'Untrusted photo attachment', 'Fixture street', $1)`, [image]), denied);
  await db.exec("reset role");
  await db.query("insert into storage.objects values ('report-images', $1, null), ('report-images', $2, $3)", [image, unattached, citizen]);
  await asUser("", "service_role");
  await db.query("select public.submit_trusted_report($1, $2)", [citizen, JSON.stringify({
    submission_key: "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa", category: "pothole", description: "Large pothole near crossing",
    location_text: "Market Street", image_path: image, latitude: 19.07, longitude: 72.87, severity: "high",
  })]);
  await asUser(reviewer);
  assert.deepEqual(await rows("select name from storage.objects where name = $1", [image]), []);
  await asUser(citizen);
  assert.deepEqual(await rows("select name from storage.objects where name = $1", [image]), [{ name: image }]);
  const [{ id }] = await rows("select id from public.reports where image_path = $1", [image]);
  await asUser("", "service_role");
  await db.query("select public.submit_trusted_report($1, $2)", [citizen, JSON.stringify({
    submission_key: "aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa", category: "pothole",
    description: "Another pothole report", location_text: "Park Street",
  })]);
  await asUser(citizen);
  assert.equal((await rows("select id from public.reports")).length, 2);
  assert.deepEqual(await rows("select id from public.report_status_history"), []);
  await assert.rejects(db.query("update public.reports set status = 'resolved'"), denied);
  await assert.rejects(db.query("select public.admin_update_report($1, 'submitted', 'resolved', null, 'Unauthorized')", [id]), denied);

  await db.exec("reset role");
  await asUser("", "service_role");
  assert.deepEqual(await rows(`select
    public.has_nearby_report('pothole', 19.07, 72.87) as nearby,
    public.has_nearby_report('pothole', 19.08, 72.87) as distant,
    public.has_nearby_report('water_leakage', 19.07, 72.87) as wrong_category,
    public.has_nearby_report('pothole', 91, 72.87) as invalid`),
    [{ nearby: true, distant: false, wrong_category: false, invalid: false }]);
  const analysisSubmissionKey = "99999999-9999-4999-8999-999999999999";
  await db.exec("begin");
  await db.query("select public.submit_trusted_report($1, $2)", [citizen, JSON.stringify({
    submission_key: analysisSubmissionKey, category: "pothole", description: "Citizen edited description",
    location_text: "Fixture street", image_path: citizen + "/99999999-9999-4999-8999-999999999999.jpg",
    analysis_status: "completed", ai_findings: { description: "Provider suggestion" },
    analysis_receipt: "test-placeholder-receipt",
  })]);
  await asUser(citizen);
  assert.deepEqual(await rows(`select description, ai_findings, analysis_status, analysis_validated_at is not null as validated
    from public.reports where submission_key = $1`, [analysisSubmissionKey]), [{
    description: "Citizen edited description", ai_findings: { description: "Provider suggestion" },
    analysis_status: "completed", validated: true,
  }]);
  await db.exec("rollback");
  await asUser("", "service_role");
  await db.exec("begin");
  const acquire = async (actor) => (await rows("select public.acquire_civic_request($1, 'photo-analysis') as lease", [actor]))[0].lease;
  const release = (lease) => db.query("select public.release_civic_request($1)", [lease]);
  const firstLease = await acquire(citizen);
  assert.ok(firstLease);
  assert.equal(await acquire(citizen), null);
  const otherLeases = [];
  for (let i = 0; i < 7; i++) {
    const lease = await acquire(randomUUID());
    assert.ok(lease);
    otherLeases.push(lease);
  }
  assert.equal(await acquire(randomUUID()), null);
  for (const lease of [firstLease, ...otherLeases]) await release(lease);
  for (let i = 0; i < 7; i++) {
    const lease = await acquire(citizen);
    assert.ok(lease);
    await release(lease);
  }
  assert.equal(await acquire(citizen), null);
  await db.exec("reset role");
  await db.exec("update civic_issue.request_budgets set window_start = window_start - interval '10 minutes'");
  await asUser("", "service_role");
  assert.ok(await acquire(citizen));
  await db.exec("reset role");
  await db.exec("update civic_issue.request_leases set expires_at = clock_timestamp() - interval '1 second'");
  await asUser("", "service_role");
  assert.ok(await acquire(citizen));
  await db.exec("rollback");
  await db.exec("reset role");
  await db.query("insert into public.admin_profiles (user_id) values ($1)", [admin]);
  await asUser(admin);
  assert.deepEqual(await rows("select name from storage.objects"), [{ name: image }]);
  assert.equal((await rows("select id from public.reports")).length, 3);
  assert.equal((await rows("select id from public.report_status_history")).length, 3);
  const [{ issue_id: issue }] = await rows("select public.admin_link_report_issue($1, null, 'New issue') as issue_id", [id]);
  assert.deepEqual(await rows("select public.admin_link_report_issue($1, null, 'Retry') as issue_id", [id]), [{ issue_id: issue }]);
  const [{ id: sibling }] = await rows("select id from public.reports where location_text = 'Park Street'");
  assert.deepEqual(await rows("select public.admin_link_report_issue($1, $2, 'Same pothole') as issue_id", [sibling, issue]), [{ issue_id: issue }]);
  await assert.rejects(db.query("select public.admin_link_report_issue($1, null, 'Separate')", [sibling]), { code: "23505" });
  const [{ id: otherCategory }] = await rows("select id from public.reports where location_text = 'Old town'");
  await assert.rejects(db.query("select public.admin_link_report_issue($1, $2, 'Wrong category')", [otherCategory, issue]), { code: "22023" });
  await assert.rejects(db.query("select * from civic_issue.report_links"), denied);
  await assert.rejects(db.query("select civic_issue.evaluate_due_slas()"), denied);
  const before = await metrics();
  assert.equal(before.total, 2);
  assert.equal(before.urgent, 1);
  assert.equal(before.severities.unrated, 1);
  assert.equal(before.hotspots[0].count, 1);
  assert.equal(before.oldest.length, 2);
  assert.equal((await rows("select public.admin_report_metrics() as result"))[0].result.total, 3);
  await assert.rejects(db.query("select public.admin_report_metrics(current_date, current_date + 367)"), /Invalid date range/);
  await assert.rejects(db.query("select public.admin_update_report($1, 'submitted', 'resolved', null, null)", [id]), /Invalid report update/);
  await db.query("select public.admin_update_report($1, 'submitted', 'in_review', 'Inspection pending', null)", [id]);
  await assert.rejects(db.query("select public.admin_update_report($1, 'submitted', 'resolved', null, 'Filled')", [id]), /Report status changed/);
  await db.query("select public.admin_update_report($1, 'in_review', 'resolved', 'Inspection complete', 'Filled')", [id]);
  assert.deepEqual(await rows("select details from public.report_resolutions where report_id = $1", [id]), [{ details: "Filled" }]);
  assert.deepEqual(await rows("select status from public.report_status_history where report_id = $1 order by id", [id]), [
    { status: "submitted" }, { status: "in_review" }, { status: "resolved" },
  ]);
  assert.equal((await metrics()).urgent, 0);
  const duplicates = await rows("select * from public.find_possible_report_duplicates('pothole', 19.07, 72.87)");
  assert.equal(duplicates.find((candidate) => candidate.report_id === id).status, "resolved");
  assert.deepEqual(await rows("select public.admin_get_report_issue($1) as issue_id", [id]), [{ issue_id: issue }]);
  const triage = async (report = id) => (await rows("select public.admin_issue_triage($1) as triage", [report]))[0].triage;
  assert.equal((await triage()).membership.summary.affected, 1);
  assert.equal((await triage()).membership.summary.priority, "low");

  await db.exec("reset role");
  const addedReports = await rows(`
    insert into public.reports (reporter_id, category, description, location_text)
    values ($1, 'pothole', 'Synthetic second reporter', 'Synthetic site'),
      ($2, 'pothole', 'Synthetic third reporter', 'Synthetic site') returning id
  `, [admin, reviewer]);
  await asUser(admin);
  await Promise.all(addedReports.map((report) =>
    db.query("select public.admin_link_report_issue($1, $2, 'Same issue')", [report.id, issue])));
  assert.equal((await triage()).membership.summary.affected, 3);
  assert.equal((await triage()).membership.summary.priority, "medium");
  await db.query("select public.admin_issue_triage_decision($1, $2, 'priority', 'Safety review', 'high')", [id, issue]);
  assert.equal((await triage()).membership.summary.priority, "high");
  assert.equal((await triage()).history[0].kind, "priority_override");
  await db.query("select public.admin_issue_triage_decision($1, $2, 'priority', 'Resume automatic', 'automatic')", [id, issue]);
  const detached = addedReports[0].id;
  const { link_id: linkId } = (await triage(detached)).membership;
  await db.query("select public.admin_issue_triage_decision($1, $2, 'unlink', 'Different defect', $3)", [detached, issue, linkId]);
  assert.equal((await triage(detached)).membership, null);
  assert.equal((await triage()).membership.summary.affected, 2);
  assert.equal((await triage()).membership.summary.priority, "low");
  assert.equal((await triage()).history[0].kind, "unlinked");
  assert.equal((await rows("select count(*)::int as count from public.reports where id = $1", [detached]))[0].count, 1);
  await db.exec("reset role");
  assert.deepEqual(await rows("select civic_issue.start_sla($1, now()) as cycle", [issue]), [{ cycle: null }]);
  await db.exec(`
    insert into civic_issue.sla_policies (version, effective_at, triage_hours, follow_up_hours)
      values ('fixture', now() - interval '10 days', 1, 24);
    insert into civic_issue.sla_targets
      select p.id, target.severity::public.report_severity, target.ack, target.assignment, target.resolution
      from civic_issue.sla_policies p cross join (values
        ('low', 24, 72, 336), ('medium', 8, 24, 168), ('high', 2, 6, 48)
      ) target(severity, ack, assignment, resolution) where p.version = 'fixture';
  `);
  await db.query("select civic_issue.start_sla($1, now() - interval '3 days')", [issue]);
  assert.deepEqual(await rows("select civic_issue.evaluate_due_slas() as processed"), [{ processed: 1 }]);
  assert.deepEqual(await rows("select civic_issue.evaluate_due_slas() as processed"), [{ processed: 0 }]);
  assert.deepEqual(await rows("select level from civic_issue.sla_escalations order by level"), [{ level: 1 }, { level: 2 }]);
  assert.equal((await rows("select escalation_id from civic_issue.sla_drafts where obsolete_at is null")).length, 2);
  await db.query("select civic_issue.record_sla_progress($1, now(), 'high', false)", [issue]);
  assert.equal((await rows("select id from civic_issue.sla_milestones")).length, 1);
  assert.equal((await rows("select escalation_id from civic_issue.sla_drafts where obsolete_at is null")).length, 0);
  await db.exec("update civic_issue.sla_targets set resolution_hours = 72 where severity = 'high'");
  await db.query("select civic_issue.record_sla_progress($1, now(), null, true)", [issue]);
  assert.deepEqual(await rows(`
    select m.kind, m.due_at = c.eligible_at + interval '48 hours' as snapshot_retained
    from civic_issue.sla_milestones m join civic_issue.sla_cycles c on c.id = m.cycle_id where m.kind = 'verification'
  `), [{ kind: "verification", snapshot_retained: true }]);
  await asUser(admin);
  assert.equal((await triage()).membership.summary.priority, "high");
  assert.equal((await rows("select * from public.admin_get_issue_sla($1)", [issue])).length, 4);
  assert.deepEqual((await rows("select distinct status from public.admin_get_issue_drafts($1)", [issue])), [{ status: "obsolete" }]);
  await db.exec("reset role");
  const [{ id: verification }] = await rows("update civic_issue.sla_milestones set attained_at = due_at where kind = 'verification' returning id");
  await db.query("select civic_issue.evaluate_sla_milestone(id, due_at + interval '1 hour') from civic_issue.sla_milestones where id = $1", [verification]);
  assert.deepEqual(await rows("select level from civic_issue.sla_escalations where milestone_id = $1", [verification]), []);
  await db.query("update civic_issue.sla_milestones set attained_at = null where id = $1", [verification]);
  await asUser(admin);
  const [{ issue_id: newlyCovered }] = await rows("select public.admin_link_report_issue($1, null, 'New covered issue') as issue_id", [otherCategory]);
  await db.query("select public.admin_acknowledge_issue($1, 'medium')", [newlyCovered]);
  assert.equal((await rows("select * from public.admin_get_issue_sla($1)", [newlyCovered])).length, 1);
  await db.exec("reset role");
  await db.query("select civic_issue.record_sla_progress($1, now(), null, true)", [newlyCovered]);
  await asUser(admin);
  assert.equal((await rows("select * from public.admin_get_issue_sla($1)", [newlyCovered])).length, 4);

  const attempt = "44444444-4444-4444-8444-444444444444";
  const rejectedAttempt = "55555555-5555-4555-8555-555555555555";
  const afterPath = admin + "/" + attempt + ".jpg";
  const rejectedPath = admin + "/" + rejectedAttempt + ".jpg";
  const legacySubmit = "select public.admin_submit_issue_resolution($1, $2, $3, 'Patched road', $4, $5)";
  const submitEvidence = "select public.admin_submit_issue_resolution($1, $2, $3, 'Patched road', $4, $5, $6, $7, $8, $9, $10)";
  const reviewEvidence = "select public.admin_review_issue_resolution($1, $2, $3, $4)";
  const gps = [true, 19.07, 72.87, 10, null];
  const beforeHash = "a".repeat(64);
  const afterHash = "b".repeat(64);
  const gpsSubmission = [issue, attempt, id, beforeHash, afterHash, ...gps];
  await assert.rejects(db.query(submitEvidence, gpsSubmission), /After photo is unavailable/);
  await assert.rejects(db.query(legacySubmit, gpsSubmission.slice(0, 5)), denied);
  await db.exec("reset role");
  await assert.rejects(db.query("update civic_issue.issues set state = 'verified' where id = $1", [issue]), /Closing requires/);
  await assert.rejects(db.query("update civic_issue.issues set state = 'closed_unverified' where id = $1", [issue]), /Closing requires/);
  await asUser(citizen);
  await assert.rejects(db.query(submitEvidence, gpsSubmission), denied);
  await assert.rejects(db.query(reviewEvidence, [issue, attempt, "verified", "Unauthorized"]), denied);
  await assert.rejects(db.query("insert into storage.objects values ('resolution-evidence', $1, auth.uid())", [afterPath]), denied);
  await asUser(admin);
  await db.query("insert into storage.objects values ('resolution-evidence', $1, auth.uid()), ('resolution-evidence', $2, auth.uid())", [afterPath, rejectedPath]);
  await assert.rejects(db.query(submitEvidence, [newlyCovered, ...gpsSubmission.slice(1)]), { code: "22023" });
  await assert.rejects(db.query(submitEvidence, [issue, attempt, id, beforeHash, beforeHash, ...gps]), { code: "23514" });
  const checkLocation = (fields) => db.query(submitEvidence, [...gpsSubmission.slice(0, 5), ...fields]);
  await assert.rejects(checkLocation([true, 19.08, 72.87, 10, null]), /outside the permitted radius/);
  await assert.rejects(checkLocation([true, 19.0708, 72.87, 20, null]), /outside the permitted radius/);
  await assert.rejects(checkLocation([true, 19.07, 72.87, 31, null]), /accuracy is insufficient/);
  await assert.rejects(checkLocation([true, 19.07, 72.87, "NaN", null]), /accuracy is insufficient/);
  await assert.rejects(checkLocation([true, null, null, null, null]), /Invalid resolution coordinates/);
  await assert.rejects(checkLocation([false, ...gps.slice(1)]), /manual verification reason is required/);
  await assert.rejects(checkLocation([false, null, null, null, "   "]), /manual verification reason is required/);
  await db.exec("reset role");
  await db.query("update civic_issue.resolution_location_policy set max_accuracy_meters = 9");
  await asUser(admin);
  await assert.rejects(checkLocation(gps), /accuracy is insufficient/);
  await db.exec("reset role");
  await db.query("update civic_issue.resolution_location_policy set max_accuracy_meters = 30");
  await db.query("delete from civic_issue.issue_points where issue_id = $1", [issue]);
  await asUser(admin);
  await assert.rejects(checkLocation(gps), /Original issue coordinates are unavailable/);
  await db.exec("reset role");
  await db.query("insert into civic_issue.issue_points values ($1, 'SRID=4326;POINT(72.87 19.07)'::extensions.geography)", [issue]);
  await asUser(admin);
  assert.deepEqual(await rows("select id from public.admin_get_issue_resolutions($1)", [issue]), []);
  await db.query(submitEvidence, [issue, rejectedAttempt, id, beforeHash, "c".repeat(64), false, null, null, null, "GPS unavailable under cover"]);
  const [manual] = await rows("select location_method, exception_reason, submitted_at <= now() as timestamped from public.admin_get_issue_resolutions($1)", [issue]);
  assert.deepEqual(manual, { location_method: "manual", exception_reason: "GPS unavailable under cover", timestamped: true });
  await assert.rejects(db.query(reviewEvidence, [issue, rejectedAttempt, "verified", "Self review"]), denied);
  assert.deepEqual(await rows("delete from storage.objects where name = $1 returning name", [rejectedPath]), []);
  await db.exec("reset role");
  await db.query("insert into public.admin_profiles (user_id) values ($1)", [reviewer]);
  await asUser(reviewer);
  assert.deepEqual(await rows("select name from storage.objects where bucket_id = 'resolution-evidence'"), [{ name: rejectedPath }]);
  await db.query(reviewEvidence, [issue, rejectedAttempt, "rejected", "Repair is outside frame"]);
  await asUser(admin);
  await db.query("select public.admin_update_report($1, 'resolved', 'in_progress', 'Legacy report status retained', null)", [id]);
  await assert.rejects(db.query(submitEvidence, [issue, attempt, id, beforeHash, "c".repeat(64), ...gps]), { code: "23505" });
  await db.query(submitEvidence, gpsSubmission);
  await db.query(submitEvidence, gpsSubmission);
  const [checked] = await rows("select location_method, distance_meters, accuracy_meters, radius_meters from public.admin_get_issue_resolutions($1) where id = $2", [issue, attempt]);
  assert.deepEqual(checked, { location_method: "gps", distance_meters: 0, accuracy_meters: 10, radius_meters: 100 });
  await asUser(reviewer);
  await db.query(reviewEvidence, [issue, attempt, "verified", "Compared before and after"]);
  assert.deepEqual(await rows("select * from public.admin_get_issue_sla($1)", [issue]), []);
  assert.deepEqual(await rows("select status from public.reports where id = $1", [id]), [{ status: "in_progress" }]);
  await asUser(citizen);
  assert.deepEqual(await rows("select name from storage.objects where bucket_id = 'resolution-evidence'"), []);
  await asUser("", "anon");
  await assert.rejects(db.query("select * from public.admin_get_issue_resolutions($1)", [issue]), denied);
  await assert.rejects(db.query(submitEvidence, gpsSubmission), denied);
  await db.exec("reset role");
  await assert.rejects(db.query("delete from civic_issue.resolution_location_checks where attempt_id = $1", [attempt]), /audit history/);
  await assert.rejects(db.query("update civic_issue.resolution_attempts set review_note = 'Edited' where id = $1", [attempt]), /audit history/);
  assert.deepEqual(await rows(`
    select i.state, m.attained_at = c.closed_at as closed_at_verification from civic_issue.issues i
    join civic_issue.sla_cycles c on c.issue_id = i.id
    join civic_issue.sla_milestones m on m.cycle_id = c.id and m.kind = 'verification' where i.id = $1
  `, [issue]), [{ state: "verified", closed_at_verification: true }]);
  assert.deepEqual(await rows(`
    select civic_issue.public_count_band(0) zero, civic_issue.public_count_band(4) small,
      civic_issue.public_count_band(5) band, civic_issue.public_rate_band(9, 10) rare_complement,
      civic_issue.public_rate_band(5, 10) rate
  `), [{ zero: "zero", small: "suppressed", band: "5–9", rare_complement: null, rate: "50–74%" }]);
  await db.exec(`
    insert into civic_issue.ward_releases (month_start, boundary_version, boundary_source, attribution)
      values ('2020-01-01', repeat('a', 64), 'https://example.invalid/wards', 'Synthetic ward boundaries');
    insert into civic_issue.ward_release_rows (
      month_start, corporation_code, ward_number, ward_name, coverage, issue_volume, boundary
    ) values ('2020-01-01', 'synthetic', '1', 'Test Ward', 'covered', 'suppressed',
      '{"type":"MultiPolygon","coordinates":[[[[77,12],[78,12],[78,13],[77,12]]]],"private":"discard"}');
  `);
  await asUser("", "anon");
  assert.deepEqual(await rows("select public.get_public_ward_snapshot() as snapshot"), [{ snapshot: null }]);
  await db.exec("reset role");
  await db.exec("update civic_issue.ward_releases set published_at = clock_timestamp()");
  await assert.rejects(db.query("update civic_issue.ward_release_rows set issue_volume = 'zero'"), { code: "P0001" });
  await asUser("", "anon");
  const [{ snapshot }] = await rows("select public.get_public_ward_snapshot() as snapshot");
  assert.deepEqual(Object.keys(snapshot.wards[0]).sort(), [
    "boundary", "corporation_code", "coverage", "issue_volume", "sla_rate", "sla_volume", "verification_rate", "ward_name", "ward_number",
  ]);
  assert.equal(snapshot.wards[0].issue_volume, "suppressed");
  assert.equal(snapshot.wards[0].boundary.private, undefined);
  await db.exec("reset role");
  await db.exec("update civic_issue.ward_releases set withdrawn_at = clock_timestamp()");
  await asUser("", "anon");
  assert.deepEqual(await rows("select public.get_public_ward_snapshot() as snapshot"), [{ snapshot: null }]);
  await db.exec("reset role");
  await db.query("delete from public.admin_profiles where user_id = $1", [admin]);
  await asUser(admin);
  assert.deepEqual(await rows("select id from public.reports where id = $1", [id]), []);
  assert.deepEqual(await rows("select name from storage.objects"), []);
  assert.deepEqual(await rows("select * from public.report_resolutions"), []);
  await assert.rejects(db.query("select public.admin_report_metrics()"), denied);
});
