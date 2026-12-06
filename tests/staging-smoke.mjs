import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { Agent, fetch as undiciFetch } from "undici";
import sharp from "sharp";

const required = [
  "CIVICLENS_STAGING_URL", "CIVICLENS_STAGING_PROJECT_REF", "CIVICLENS_LIVE_PROJECT_REF", "CIVICLENS_STAGING_KEY",
  "CIVICLENS_STAGING_CITIZEN_EMAIL", "CIVICLENS_STAGING_CITIZEN_PASSWORD",
  "CIVICLENS_STAGING_ADMIN_EMAIL", "CIVICLENS_STAGING_ADMIN_PASSWORD",
  "CIVICLENS_STAGING_OTHER_CITIZEN_EMAIL", "CIVICLENS_STAGING_OTHER_CITIZEN_PASSWORD",
];
const {
  CIVICLENS_STAGING_URL: url, CIVICLENS_STAGING_PROJECT_REF: staging,
  CIVICLENS_LIVE_PROJECT_REF: live, CIVICLENS_STAGING_KEY: key,
} = process.env;
const resolutionOnly = process.argv.includes("--resolution-storage");
const permissionsOnly = process.argv.includes("--phase-51-permissions");
const checks = new Map(permissionsOnly ? [
  ["Synthetic citizen authentication", "BLOCKED"],
  ["Phase 5.1 staging schema", "BLOCKED"],
  ["Duplicate and trusted RPC denials", "BLOCKED"],
  ["Direct report write denial", "BLOCKED"],
] : resolutionOnly ? [
  ["Resolution evidence admin access", "BLOCKED"],
  ["Resolution evidence citizen and anonymous denial", "BLOCKED"],
] : [
  ["Citizen authentication", "BLOCKED"], ["Admin authentication", "BLOCKED"],
  ["Private evidence upload", "BLOCKED"], ["Signed evidence download and expiry", "BLOCKED"],
]);
const roles = ["CITIZEN", "ADMIN", "OTHER_CITIZEN"];

function preflight() {
  const missing = required.filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    console.log("Missing variables: " + missing.join(", "));
    return false;
  }
  if (staging !== "rpetjnuvgyuiygxfnlza" || url !== "https://" + staging + ".supabase.co"
    || !/^[a-z0-9]{20}$/.test(live) || live === staging || !key.startsWith("sb_publishable_")
    || new Set(roles.map((role) => credential(role, "EMAIL").trim().toLowerCase())).size !== 3) {
    console.log("Invalid staging scope, publishable key type, or synthetic account configuration.");
    return false;
  }
  console.log("All required staging variables are present; staging scope confirmed.");
  return true;
}
function credential(role, field) {
  return process.env["CIVICLENS_STAGING_" + role + "_" + field];
}
async function check(name, operation) {
  checks.set(name, "FAIL");
  const result = await operation();
  checks.set(name, "PASS");
  return result;
}

async function verify() {
  const dispatcher = new Agent({ connect: { family: 4, timeout: 8000 } });
  const transport = (input, init) => undiciFetch(input, {
    ...init, dispatcher, redirect: "error",
    signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
  });
  const client = () => createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: transport },
  });
  const citizen = client();
  const admin = client();
  const other = client();
  const anonymous = client();
  const signedIn = [];
  let uploadedPath;
  const bucketName = resolutionOnly ? "resolution-evidence" : "report-images";
  const bucket = (resolutionOnly ? admin : citizen).storage.from(bucketName);
  async function signIn(supabase, role) {
    const login = await supabase.auth.signInWithPassword({
      email: credential(role, "EMAIL"), password: credential(role, "PASSWORD"),
    });
    if (permissionsOnly && login.error) {
      const code = /^[a-z0-9_]{1,60}$/.test(login.error.code ?? "") ? login.error.code : "unavailable";
      console.log(`Staging sign-in failed (HTTP ${Number(login.error.status) || 0}, code ${code}).`);
    }
    assert.ok(!login.error && login.data.session && login.data.user);
    signedIn.push(supabase);
    const verified = await supabase.auth.getUser();
    assert.ok(!verified.error && verified.data.user?.id === login.data.user.id
      && verified.data.user.email_confirmed_at);
    const membership = await supabase.rpc("is_civic_admin");
    assert.ok(!membership.error && membership.data === (role === "ADMIN"));
    return verified.data.user.id;
  }
  async function expectForbidden(supabase, reportId) {
    const args = { target_report: reportId };
    const triage = await supabase.rpc("admin_issue_triage", args);
    const correction = await supabase.rpc("admin_issue_triage_decision", {
      ...args, target_issue: randomUUID(), command: "unlink", reason: "Synthetic access probe",
    });
    assert.ok(triage.error?.code === "42501" && correction.error?.code === "42501");
  }
  const storageDenied = (error) => error && [400, 401, 403, 404].includes(Number(error.statusCode ?? error.status));

  try {
    if (permissionsOnly) {
      await check("Synthetic citizen authentication", () => signIn(citizen, "CITIZEN"));
      await check("Phase 5.1 staging schema", async () => {
        const probe = await citizen.from("reports").select("analysis_validated_at").limit(0);
        if (probe.error && /^[A-Z0-9]{5,8}$/.test(probe.error.code)) {
          console.log("Staging schema probe error code: " + probe.error.code);
        }
        assert.ok(!probe.error);
      });
      await check("Duplicate and trusted RPC denials", async () => {
        const invalidLocation = { issue_category: "pothole", issue_latitude: 91, issue_longitude: 0 };
        for (const unauthorized of [anonymous, citizen]) {
          const projection = await unauthorized.from("report_duplicate_candidates").select("report_id").limit(0);
          assert.equal(projection.error?.code, "42501");
          for (const [routine, args] of [
            ["find_possible_report_duplicates", invalidLocation],
            ["has_nearby_report", invalidLocation],
            ["submit_trusted_report", { actor: null, submission: {} }],
            ["acquire_civic_request", { actor: null, operation_name: "photo-analysis" }],
          ]) {
            const denied = await unauthorized.rpc(routine, args);
            assert.equal(denied.error?.code, "42501");
          }
        }
      });
      await check("Direct report write denial", async () => {
        // A null category cannot create a row even against the older grant set.
        const denied = await citizen.from("reports").insert({ category: null });
        assert.equal(denied.error?.code, "42501");
      });
      return;
    }
    if (resolutionOnly) {
      const image = await check("Resolution evidence admin access", async () => {
        const staffId = await signIn(admin, "ADMIN");
        const probe = await admin.rpc("admin_get_issue_resolutions", { target_issue: randomUUID() });
        assert.ok(!probe.error && probe.data.length === 0);
        const image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#245042" } }).jpeg().toBuffer();
        uploadedPath = staffId + "/" + randomUUID() + ".jpg";
        const uploaded = await bucket.upload(uploadedPath, image, { contentType: "image/jpeg", upsert: false });
        assert.ok(!uploaded.error && uploaded.data?.path === uploadedPath);
        const downloaded = await bucket.download(uploadedPath);
        assert.ok(!downloaded.error && image.equals(Buffer.from(await downloaded.data.arrayBuffer())));
        return image;
      });
      await check("Resolution evidence citizen and anonymous denial", async () => {
        const citizenId = await signIn(citizen, "CITIZEN");
        for (const unauthorized of [anonymous, citizen]) {
          const storage = unauthorized.storage.from(bucketName);
          assert.ok(storageDenied((await storage.download(uploadedPath)).error));
          assert.ok(storageDenied((await storage.createSignedUrl(uploadedPath, 15)).error));
        }
        const citizenUpload = await citizen.storage.from(bucketName).upload(citizenId + "/" + randomUUID() + ".jpg",
          image, { contentType: "image/jpeg", upsert: false });
        if (!citizenUpload.error) await citizen.storage.from(bucketName).remove([citizenUpload.data.path]);
        assert.ok(storageDenied(citizenUpload.error));
      });
      return;
    }
    const { owner, reportId } = await check("Citizen authentication", async () => {
      const owner = await signIn(citizen, "CITIZEN");
      const otherId = await signIn(other, "OTHER_CITIZEN");
      assert.ok(owner !== otherId);
      const fixtureKey = randomUUID();
      console.log("Synthetic fixture submission key: " + fixtureKey);
      const report = await citizen.from("reports").insert({
        category: "pothole", description: "CivicLens staging smoke fixture", location_text: "Synthetic fixture",
        submission_key: fixtureKey,
      }).select("id").single();
      assert.ok(!report.error && report.data?.id);
      const reportId = report.data.id;
      const hidden = await other.from("reports").select("id").eq("id", reportId);
      assert.ok(!hidden.error && hidden.data.length === 0);
      await expectForbidden(citizen, reportId);
      return { owner, reportId };
    });
    await check("Admin authentication", async () => {
      assert.ok(await signIn(admin, "ADMIN") !== owner);
      const link = await admin.rpc("admin_link_report_issue", {
        target_report: reportId, target_issue: null, decision_reason: "Synthetic staging smoke",
      });
      assert.ok(!link.error && link.data);
      const correction = await admin.rpc("admin_issue_triage_decision", {
        target_report: reportId, target_issue: link.data, command: "priority",
        reason: "Synthetic staging smoke", value: "high",
      });
      assert.ok(!correction.error);
      const triage = await admin.rpc("admin_issue_triage", { target_report: reportId });
      assert.ok(!triage.error && triage.data?.membership?.summary?.override === "high"
        && triage.data.membership.summary.affected === 1);
    });
    const { path, image } = await check("Private evidence upload", async () => {
      const path = owner + "/" + randomUUID() + ".jpg";
      const image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#245042" } }).jpeg().toBuffer();
      uploadedPath = path;
      const upload = await bucket.upload(path, image, { contentType: "image/jpeg", cacheControl: "0", upsert: false });
      assert.ok(!upload.error && upload.data?.path === path);
      for (const unauthorized of [anonymous, other]) {
        const downloaded = await unauthorized.storage.from("report-images").download(path);
        assert.ok(storageDenied(downloaded.error));
      }
      return { path, image };
    });
    await check("Signed evidence download and expiry", async () => {
      const ttl = 15;
      const signed = await bucket.createSignedUrls([path], ttl);
      const address = signed.data?.[0]?.signedUrl;
      console.log("Owner signing: " + (address ? "URL returned" : "no URL returned"));
      assert.ok(!signed.error && address && new URL(address).origin === url);
      const started = Date.now();
      const token = new URL(address).searchParams.get("token");
      const { exp } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
      // The same signed URL must work before its embedded deadline and fail after it.
      assert.ok(Number.isFinite(exp) && Math.abs(exp * 1000 - started - ttl * 1000) <= 5000);
      const read = () => transport(address, { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
      const original = await read();
      console.log("Signed download before expiry: HTTP " + original.status);
      assert.ok(original.status === 200 && image.equals(Buffer.from(await original.arrayBuffer())));
      for (const unauthorized of [anonymous, other]) {
        const denied = await unauthorized.storage.from("report-images").createSignedUrl(path, ttl);
        console.log("Unauthorized signing: HTTP " + Number(denied.error?.statusCode ?? denied.error?.status));
        assert.ok(storageDenied(denied.error));
      }
      await delay(Math.max(0, (exp + 2) * 1000 - Date.now()));
      const expired = await read();
      console.log("Signed download after expiry: HTTP " + expired.status);
      assert.ok([400, 401, 403].includes(expired.status));
      await expired.body?.cancel();
    });
  } finally {
    if (uploadedPath) {
      try {
        const removed = await bucket.remove([uploadedPath]);
        if (removed.error || removed.data?.length !== 1) throw new Error();
        console.log("Synthetic Storage object removed.");
      } catch {
        console.log("Storage cleanup could not be confirmed for synthetic object: " + uploadedPath);
        process.exitCode = 1;
      }
    }
    await Promise.allSettled(signedIn.map((supabase) => supabase.auth.signOut({ scope: "local" })));
    await dispatcher.destroy();
  }
}

if (!preflight()) process.exitCode = 1;
else if (!process.argv.includes("--check-env")) {
  try { await verify(); }
  catch { process.exitCode = 1; }
}
if (!process.argv.includes("--check-env")) {
  for (const [name, result] of checks) console.log(result + " " + name);
}
