"use client";

import { useReducer } from "react";
import { Clock3, ClipboardList, RotateCcw, ScanLine } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { createDemo, demoPortfolio, reduceDemo, type DemoAction, type DemoStep } from "@/lib/demo/scenario";
import { DemoEvidence } from "./demo-evidence";

const clock = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});

const stepNames: Record<DemoStep, string> = {
  intake: "Intake", clustered: "Shared issue", triaged: "Assigned", review: "Evidence review", verified: "Verified",
};

const milestoneNames = {
  triage: "Triage", acknowledgement: "Acknowledge", assignment: "Assign", verification: "Verify repair",
};

const card = "rounded-2xl border border-border bg-card p-5 sm:p-6";

export function DemoWorkbench() {
  const [state, dispatch] = useReducer(reduceDemo, undefined, createDemo);
  const { step, reports, time, milestones, drafts, events } = state;
  const portfolio = demoPortfolio(state);
  const resolved = portfolio.filter((issue) => issue.status === "Resolved").length;
  const escalated = portfolio.filter((issue) => issue.escalation > 0).length;
  const reportCount = portfolio.reduce((count, issue) => count + issue.reports.length, 0);
  const nextAction: Partial<Record<DemoStep, { title: string; action: DemoAction; guidance: string }>> = {
    intake: reports === 1
      ? { title: "Submit nearby sample report", action: { type: "submit" }, guidance: "Add a second report about the same pothole." }
      : { title: "Confirm shared issue", action: { type: "cluster" }, guidance: "The sample reports are 42 m apart. Link them to one issue." },
    clustered: { title: "Confirm triage and routing", action: { type: "triage" }, guidance: "Confirm high severity and assign the issue to the sample Roads queue." },
    triaged: { title: "Submit sample evidence", action: { type: "propose" }, guidance: "Advance the clock past the verification deadline to see an escalation draft, or submit the sample evidence now." },
  };
  const current = nextAction[step];

  return <main className="min-h-screen bg-[#f2f5ef]">
    <header className="border-b border-[#29494a] bg-[#13343b] text-white">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-5 sm:px-8">
        <ScanLine aria-hidden="true" size={25} />
        <p className="font-semibold">CivicLens <span className="ml-2 text-sm font-normal text-teal-100">Demo Mode</span></p>
      </div>
    </header>
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl tracking-tight sm:text-5xl">Civic impact demo</h1>
          <p className="mt-2 text-sm text-muted-foreground">Synthetic reports, fictional wards, and a simulated SLA clock. Changes stay in this tab and reset on reload.</p>
        </div>
        <button type="button" onClick={() => dispatch({ type: "reset" })} className={buttonVariants({ variant: "outline" })}>
          <RotateCcw aria-hidden="true" size={16} /> Reset demo
        </button>
      </header>
      <section className={card} aria-labelledby="demo-portfolio">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="demo-portfolio" className="font-serif text-3xl">Synthetic issue portfolio</h2>
            <p className="mt-1 text-sm text-muted-foreground">4 fictional wards · 12 shared issues</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonVariants()} onClick={() => dispatch({ type: "duplicate" })}>Simulate New Duplicate Report</button>
            <button type="button" className={buttonVariants({ variant: "outline" })}
              onClick={() => dispatch({ type: "advance", hours: 24 })}>Fast-Forward Demo SLA Clock <span className="text-xs">+24 h</span></button>
          </div>
        </div>
        <dl className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-live="polite">
          {[
            { label: "Synthetic submissions", value: reportCount }, { label: "Open shared issues", value: portfolio.length - resolved },
            { label: "Resolved issues", value: resolved }, { label: "Simulated escalations", value: escalated },
          ].map(({ label, value }) => <div key={label} className="rounded-xl bg-muted p-3">
            <dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 font-serif text-3xl">{value}</dd>
          </div>)}
        </dl>
        <p className="mb-3 text-sm text-muted-foreground">Simulated time {clock.format(time)} IST. Open an issue to see its linked submissions.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {portfolio.map((issue) => <details key={issue.id} className="rounded-xl border border-border p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{issue.name}
              <span className="ml-2 font-normal text-muted-foreground">· {issue.status}</span>
            </summary>
            <p className="mt-2">{issue.ward} · {issue.category} · {issue.reports.length} linked synthetic reports</p>
            {issue.escalation > 0 && <p className="mt-1 font-medium">Simulated escalation · Level {issue.escalation}</p>}
            {issue.status === "Resolved" ? <p className="mt-1">{issue.lateResolution ? "Verified after the simulated deadline" : "Verified within the simulated SLA"}</p>
              : <p className="mt-1">{Math.abs(issue.hoursLeft)} h {issue.hoursLeft < 0 ? "overdue" : "remaining"}</p>}
            <ul className="mt-2 flex flex-wrap gap-2" aria-label="Linked synthetic submissions">
              {issue.reports.map((id) => <li key={id} className="rounded bg-muted px-2 py-1 text-xs">{id}</li>)}
            </ul>
            {issue.id === "DEMO-13" && <div className="mt-3"><DemoEvidence /></div>}
          </details>)}
        </div>
      </section>
      <h2 className="font-serif text-3xl">From report to verified repair</h2>
      <div className="grid items-start gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-5">
          <section className={card} aria-labelledby="demo-issue">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="demo-issue" className="text-xl font-semibold">Pothole on Sample Street</h2>
              <p role="status" className="rounded-full bg-[#e0eee6] px-3 py-1 text-sm font-medium text-[#245042]">{stepNames[step]}</p>
            </div>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center gap-2"><ClipboardList size={16} aria-hidden="true" /> R-01 · Sample citizen report</li>
              {reports === 2 && <li className="flex items-center gap-2"><ClipboardList size={16} aria-hidden="true" /> R-02 · Nearby sample report</li>}
            </ul>
            {step !== "intake" && <p className="mt-3 text-sm text-muted-foreground">DEMO-01 · {reports} linked reports{step !== "clustered" && " · Sample Ward 12 · Roads"}</p>}
            {current && <div className="mt-5 border-t border-border pt-4">
              <p className="mb-3 text-sm">{current.guidance}</p>
              <button type="button" onClick={() => dispatch(current.action)} className={buttonVariants()}>{current.title}</button>
            </div>}
            {(step === "review" || step === "verified") && <div className="mt-5 space-y-3 border-t border-border pt-4">
              <h3 className="font-semibold">Sample evidence</h3>
              <DemoEvidence />
              {step === "review" && <div className="flex flex-wrap gap-2">
                <button type="button" className={buttonVariants()} onClick={() => dispatch({ type: "verify" })}>Verify as reviewer</button>
                <button type="button" className={buttonVariants({ variant: "outline" })} onClick={() => dispatch({ type: "reject" })}>Reject evidence</button>
              </div>}
            </div>}
          </section>
          <section className={card} aria-labelledby="demo-activity">
            <h2 id="demo-activity" className="mb-3 text-lg font-semibold">Activity</h2>
            <ol className="space-y-3 text-sm">{events.slice().reverse().map((event, index) => <li key={events.length - index}>
              <time className="text-xs text-muted-foreground" dateTime={new Date(event.time).toISOString()}>{clock.format(event.time)} IST</time>
              <p>{event.text}</p>
            </li>)}</ol>
          </section>
        </div>
        <aside className="space-y-5">
          <section className={card} aria-labelledby="demo-clock">
            <h2 id="demo-clock" className="flex items-center gap-2 text-lg font-semibold"><Clock3 aria-hidden="true" size={19} /> Demo clock</h2>
            <p className="mt-2 font-medium" aria-live="polite">{clock.format(time)} IST</p>
            <p className="mt-1 text-sm text-muted-foreground">Time is paused between advances.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {([1, 24, 48] as const).map((hours) => <button type="button" key={hours}
                onClick={() => dispatch({ type: "advance", hours })}
                className={buttonVariants({ variant: "outline", className: "px-3" })}>+{hours} h</button>)}
            </div>
          </section>
          <section className={card} aria-labelledby="demo-sla">
            <h2 id="demo-sla" className="mb-3 text-lg font-semibold">Issue deadlines</h2>
            {milestones.length ? <ul className="space-y-3 text-sm">{milestones.map((item) => <li key={item.kind}>
              <p className="font-medium">{milestoneNames[item.kind]}</p>
              <p className="text-muted-foreground">Due {clock.format(item.due)} IST</p>
              <p>{item.attained === null ? (time > item.due ? "Overdue" : "Pending")
                : item.attained <= item.due ? "Completed on time" : "Completed late"}</p>
            </li>)}</ul> : <p className="text-sm text-muted-foreground">Starts when a shared issue is created.</p>}
            {drafts.length > 0 && <div className="mt-4 border-t border-border pt-3">
              <h3 className="font-semibold">Internal notice drafts</h3>
              <ul className="mt-2 space-y-2 text-sm" aria-live="polite">{drafts.map((draft) => <li key={`${draft.milestone}/${draft.level}`}>
                {milestoneNames[draft.milestone]} · Level {draft.level} · {draft.obsolete ? "Obsolete" : "Pending review"}
              </li>)}</ul>
            </div>}
          </section>
        </aside>
      </div>
    </div>
  </main>;
}
