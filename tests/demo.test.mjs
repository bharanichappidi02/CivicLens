import assert from "node:assert/strict";
import { test } from "node:test";
import { demoEntryUrl } from "../src/lib/demo/config.ts";
import { createDemo, demoPortfolio, reduceDemo } from "../src/lib/demo/scenario.ts";
import { heatmapPeriod } from "../src/lib/public/heatmap-period.ts";

function run(state, ...actions) {
  return actions.reduce(reduceDemo, state);
}

test("synthetic portfolio counts clusters, simulates duplicates and evaluates only its demo clock", () => {
  const clean = createDemo();
  const initial = demoPortfolio(clean);
  assert.equal(initial.flatMap(({ reports }) => reports).length, 27);
  assert.equal(new Set(initial.map(({ ward }) => ward)).size, 4);
  assert.equal(initial.length, 12);
  assert.equal(new Set(initial.flatMap(({ reports }) => reports)).size, 27);
  assert.ok(initial.some(({ status }) => status === "Resolved"));
  assert.ok(initial.some(({ escalation }) => escalation === 2));
  const duplicate = reduceDemo(clean, { type: "duplicate" });
  assert.equal(duplicate.time, clean.time);
  assert.equal(duplicate.reports, clean.reports);
  assert.equal(demoPortfolio(duplicate)[0].reports.length, 4);
  assert.deepEqual(demoPortfolio(duplicate).slice(1), initial.slice(1));
  const advanced = reduceDemo(duplicate, { type: "advance", hours: 24 });
  assert.equal(initial[0].status, "Near SLA");
  assert.equal(demoPortfolio(advanced)[0].status, "Overdue");
  assert.equal(demoPortfolio(advanced)[0].escalation, 1);
  assert.equal(demoPortfolio(reduceDemo(advanced, { type: "advance", hours: 24 }))[0].escalation, 2);
  assert.deepEqual(demoPortfolio(createDemo()), initial);
  assert.deepEqual(reduceDemo(advanced, { type: "reset" }), clean);
});

test("public heatmap filters permit only ordered month ranges of 12 months or less", () => {
  assert.deepEqual(heatmapPeriod("2025-04", "2026-03"), { first_month: "2025-04-01", last_month: "2026-03-01" });
  for (const range of [["2025-04", "2026-04"], ["2025-12", "2025-01"], ["2025-1", "2025-02"],
    ["2025-01-04", "2025-01"], ["0000-01", "0000-02"], ["2025-13", "2025-13"]]) {
    assert.equal(heatmapPeriod(...range), null);
  }
});

test("demo workflow starts two reports, simulates escalation and verifies the shared issue", () => {
  const original = createDemo();
  assert.equal(reduceDemo(original, { type: "verify" }), original);
  const triaged = run(original, { type: "submit" }, { type: "cluster" }, { type: "triage" });
  assert.equal(triaged.reports, 2);
  assert.equal(triaged.step, "triaged");
  assert.equal(original.reports, 1);

  const exactlyDue = reduceDemo(triaged, { type: "advance", hours: 48 });
  assert.equal(exactlyDue.drafts.length, 0);
  const late = reduceDemo(exactlyDue, { type: "advance", hours: 1 });
  const followedUp = reduceDemo(late, { type: "advance", hours: 24 });
  assert.equal(late.drafts.length, 1);
  assert.deepEqual(followedUp.drafts.map(({ level, obsolete }) => [level, obsolete]), [[1, false], [2, false]]);

  const rejected = run(followedUp, { type: "propose" }, { type: "reject" });
  assert.equal(rejected.step, "triaged");
  const verified = run(rejected, { type: "propose" }, { type: "verify" }, { type: "advance", hours: 48 });
  assert.equal(verified.step, "verified");
  assert.equal(verified.drafts.length, 2);
  assert.ok(verified.drafts.every(({ obsolete }) => obsolete));
  assert.ok(verified.milestones.every(({ attained }) => attained !== null));
  assert.deepEqual(reduceDemo(verified, { type: "reset" }), original);
});

test("a completed on-time demo stays free of escalation drafts", () => {
  const finished = run(createDemo(), { type: "submit" }, { type: "cluster" }, { type: "triage" },
    { type: "propose" }, { type: "verify" }, { type: "advance", hours: 48 }, { type: "advance", hours: 48 });
  assert.equal(finished.step, "verified");
  assert.deepEqual(finished.drafts, []);
  assert.equal(createDemo().step, "intake");
});

test("production entry requires a separate HTTPS origin and carries no query or credentials", () => {
  const settings = {
    NODE_ENV: "production",
    CIVICLENS_DEPLOYMENT_MODE: "live",
    CIVICLENS_LIVE_ORIGIN: "https://live.example.invalid",
    CIVICLENS_DEMO_ORIGIN: "https://demo.example.invalid",
  };
  const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
  try {
    Object.assign(process.env, settings);
    assert.equal(demoEntryUrl(), "https://demo.example.invalid/demo");
    for (const invalid of [
      "https://live.example.invalid", "http://demo.example.invalid", "https://demo.example.invalid/?token=example",
      "https://demo.example.invalid/path", "https://name:secret@demo.example.invalid",
    ]) {
      process.env.CIVICLENS_DEMO_ORIGIN = invalid;
      assert.equal(demoEntryUrl(), null);
    }
    process.env.NODE_ENV = "development";
    assert.equal(demoEntryUrl(), "/demo");
    process.env.CIVICLENS_DEPLOYMENT_MODE = "demo";
    assert.equal(demoEntryUrl(), null);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
