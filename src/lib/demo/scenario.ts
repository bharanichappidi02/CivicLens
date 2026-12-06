const hour = 60 * 60 * 1000;
const baseline = Date.parse("2026-11-16T03:30:00.000Z");

export type DemoStep = "intake" | "clustered" | "triaged" | "review" | "verified";
type MilestoneKind = "triage" | "acknowledgement" | "assignment" | "verification";
type Milestone = { kind: MilestoneKind; due: number; attained: number | null };
type Draft = { milestone: MilestoneKind; level: 1 | 2; detected: number; obsolete: boolean };
type Event = { time: number; text: string };
export type DemoState = {
  time: number;
  reports: 1 | 2;
  portfolioDuplicates: number;
  step: DemoStep;
  milestones: Milestone[];
  drafts: Draft[];
  events: Event[];
};

export type DemoAction =
  | { type: "submit" | "cluster" | "triage" | "propose" | "reject" | "verify" | "reset" | "duplicate" }
  | { type: "advance"; hours: 1 | 24 | 48 };

export function createDemo(): DemoState {
  return {
    time: baseline, reports: 1, portfolioDuplicates: 0, step: "intake", drafts: [], milestones: [],
    events: [{ time: baseline, text: "Sample report R-01 entered intake." }],
  };
}

function record(state: DemoState, text: string): DemoState {
  return { ...state, events: [...state.events, { time: state.time, text }] };
}

function evaluate(state: DemoState): DemoState {
  const drafts = state.drafts.map((draft) => ({
    ...draft,
    obsolete: draft.obsolete || state.step === "verified" || state.milestones.some(
      (milestone) => milestone.kind === draft.milestone && milestone.attained !== null,
    ),
  }));
  let next = { ...state, drafts };
  for (const milestone of state.milestones) {
    for (const level of [1, 2] as const) {
      const threshold = milestone.due + (level === 2 ? 24 * hour : 0);
      const stillOpen = milestone.attained === null && state.step !== "verified";
      const outcomeTime = milestone.attained ?? state.time;
      if (outcomeTime <= threshold || drafts.some((draft) => draft.milestone === milestone.kind && draft.level === level)) continue;
      drafts.push({ milestone: milestone.kind, level, detected: state.time, obsolete: !stillOpen });
      next = record(next, `${milestone.kind} breach recorded at level ${level}.`);
    }
  }
  return next;
}

export function reduceDemo(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case "reset":
      return createDemo();
    case "duplicate":
      return record({ ...state, portfolioDuplicates: state.portfolioDuplicates + 1 }, "Synthetic duplicate linked to the Cedar Loop pothole.");
    case "advance": {
      if (![1, 24, 48].includes(action.hours)) return state;
      const time = state.time + action.hours * hour;
      return evaluate({ ...state, time });
    }
    case "submit":
      return state.step === "intake" && state.reports === 1
        ? record({ ...state, reports: 2 }, "Sample report R-02 arrived 42 m from R-01.") : state;
    case "cluster":
      return state.step === "intake" && state.reports === 2
        ? record({
          ...state, step: "clustered",
          milestones: [{ kind: "triage", due: state.time + 24 * hour, attained: null }],
        }, "Operator linked both reports to issue DEMO-01.") : state;
    case "triage":
      return state.step === "clustered" ? evaluate(record({
        ...state, step: "triaged", milestones: [
          ...state.milestones.map((milestone) => ({ ...milestone, attained: state.time })),
          { kind: "acknowledgement", due: state.time + 2 * hour, attained: state.time },
          { kind: "assignment", due: state.time + 6 * hour, attained: state.time },
          { kind: "verification", due: state.time + 48 * hour, attained: null },
        ],
      }, "Operator confirmed high severity. Sample Ward 12 routed to Roads.")) : state;
    case "propose":
      return state.step === "triaged"
        ? record({ ...state, step: "review" }, "Field operator submitted the sample evidence pair.") : state;
    case "reject":
      return state.step === "review"
        ? record({ ...state, step: "triaged" }, "Independent reviewer rejected the sample evidence.") : state;
    case "verify":
      return state.step === "review" ? evaluate(record({
        ...state, step: "verified", milestones: state.milestones.map((milestone) =>
          milestone.kind === "verification" ? { ...milestone, attained: state.time } : milestone),
      }, "Independent reviewer verified the repair and closed the issue.")) : state;
  }
}

const demoWards = ["Cedar", "Lakeview", "Orchard", "Market"] as const;
const demoIssues = [
  { name: "Cedar Loop pothole", ward: 0, category: "Potholes", reports: 3, due: 4, resolved: null },
  { name: "Cedar Square streetlights", ward: 0, category: "Streetlights", reports: 2, due: -30, resolved: null },
  { name: "Grove Drive road repair", ward: 0, category: "Potholes", reports: 2, due: -5, resolved: -10 },
  { name: "Boardwalk waste pickup", ward: 1, category: "Garbage", reports: 3, due: -6, resolved: null },
  { name: "Lakeview path leak", ward: 1, category: "Water leakage", reports: 2, due: 28, resolved: null },
  { name: "Riverside lights", ward: 1, category: "Streetlights", reports: 2, due: -18, resolved: -8 },
  { name: "Orchard Lane water leak", ward: 2, category: "Water leakage", reports: 2, due: 42, resolved: null },
  { name: "Pear Walk potholes", ward: 2, category: "Potholes", reports: 3, due: -14, resolved: -22 },
  { name: "Orchard depot bins", ward: 2, category: "Garbage", reports: 2, due: 5, resolved: null },
  { name: "Market passage lights", ward: 3, category: "Streetlights", reports: 2, due: 18, resolved: null },
  { name: "Market Square collection", ward: 3, category: "Garbage", reports: 2, due: -48, resolved: -37 },
  { name: "Fountain pipe leak", ward: 3, category: "Water leakage", reports: 2, due: -14, resolved: null },
] as const;

export function demoPortfolio(state: DemoState) {
  let reportSequence = 0;
  return demoIssues.map((issue, index) => {
    const id = `DEMO-${String(index + 11).padStart(2, "0")}`;
    const reports = Array.from({ length: issue.reports }, () => `DEMO-R${String(++reportSequence).padStart(3, "0")}`);
    if (index === 0) {
      for (let duplicate = 1; duplicate <= state.portfolioDuplicates; duplicate++) reports.push(`DEMO-D${duplicate}`);
    }
    const hoursLeft = (baseline + issue.due * hour - state.time) / hour;
    const status = issue.resolved !== null ? "Resolved" : hoursLeft < 0 ? "Overdue" : hoursLeft <= 6 ? "Near SLA" : "Open";
    const escalation = issue.resolved === null && hoursLeft < 0 ? (hoursLeft < -24 ? 2 : 1) : 0;
    return { id, name: issue.name, ward: `Demo Ward ${demoWards[issue.ward]}`, category: issue.category,
      reports, status, escalation, hoursLeft, lateResolution: issue.resolved !== null && issue.resolved > issue.due };
  });
}
