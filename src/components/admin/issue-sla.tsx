import type { Database } from "@/lib/supabase/database.types";
import { panel } from "@/components/admin/workspace";
import { SlaCountdown } from "@/components/admin/sla-countdown";
import { z } from "zod";

type Milestone = Database["public"]["Functions"]["admin_get_issue_sla"]["Returns"][number];
type Draft = Database["public"]["Functions"]["admin_get_issue_drafts"]["Returns"][number];

const milestoneNames: Record<string, string> = {
  triage: "Triage",
  acknowledgement: "Acknowledge",
  assignment: "Assign",
  verification: "Verify repair",
};

const times = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});

const timelineSchema = z.object({
  as_of: z.string(),
  follow_up: z.string().nullable(),
  milestones: z.array(z.object({
    kind: z.string(), started_at: z.string().nullable(), due_at: z.string(), breach_at: z.string().nullable(),
    level: z.number().nullable(), state: z.string(), policy: z.string(),
  })),
  audit: z.array(z.object({ id: z.string(), source: z.string(), operation: z.string(), recorded_at: z.string() })),
});

const stateNames: Record<string, string> = {
  pending: "Pending", overdue: "Overdue · awaiting evaluator", breached: "Breach recorded",
  completed_on_time: "Completed on time", completed_late: "Completed late", closed: "Closed before deadline",
};

export function IssueSla({ milestones, drafts, timeline: rawTimeline, acknowledge, review, feedback }: {
  milestones: Milestone[];
  drafts: Draft[] | null;
  timeline?: Database["public"]["Functions"]["admin_sla_timeline"]["Returns"];
  acknowledge: (form: FormData) => Promise<void>;
  review: (draft: string) => Promise<void>;
  feedback: string | string[] | undefined;
}) {
  const severity = milestones.find((milestone) => milestone.severity)?.severity;
  const timeline = timelineSchema.safeParse(rawTimeline).data;
  return <section className={panel}>
    <h2 className="mb-3 text-lg font-semibold">Issue deadlines</h2>
    {timeline?.milestones[0] && <p className="mb-2 text-sm text-muted-foreground">
      Internal CivicLens policy · {timeline.milestones[0].policy}
    </p>}
    {feedback === "saved" && <p role="status" className="mb-2 text-sm">SLA update saved.</p>}
    {feedback === "error" && <p role="alert" className="mb-2 text-sm">The SLA update could not be saved.</p>}
    {timeline?.milestones.length ? <ul className="space-y-3 text-sm">
      {timeline.milestones.map((milestone) => <li key={milestone.kind}>
        <strong>{milestoneNames[milestone.kind]}</strong>
        {milestone.started_at && <p>Started <time dateTime={milestone.started_at}>{times.format(new Date(milestone.started_at))} IST</time></p>}
        <p>Due <time dateTime={milestone.due_at}>{times.format(new Date(milestone.due_at))} IST</time></p>
        {milestone.state === "pending" ? <SlaCountdown due={milestone.due_at} asOf={timeline.as_of} />
          : <p>{stateNames[milestone.state]}</p>}
        {milestone.breach_at && <p>Breached <time dateTime={milestone.breach_at}>{times.format(new Date(milestone.breach_at))} IST</time></p>}
        {milestone.level && <p>Escalation level {milestone.level}</p>}
      </li>)}
    </ul> : milestones.length ? <ul className="space-y-2 text-sm">
      {milestones.map((milestone) => <li key={milestone.kind}>
        <strong>{milestoneNames[milestone.kind]}</strong>
        <p>Due <time dateTime={milestone.due_at}>{times.format(new Date(milestone.due_at))} IST</time></p>
        {milestone.attained_at
          ? <p>{Date.parse(milestone.attained_at) <= Date.parse(milestone.due_at) ? "Completed on time" : "Completed late"}</p>
          : <p>{milestone.breached ? "Breach recorded" : "Pending"}</p>}
      </li>)}
    </ul> : <p className="text-sm">No active SLA cycle.</p>}
    {milestones.length > 0 && !severity && <form action={acknowledge} className="mt-3 flex flex-wrap items-end gap-2 text-sm">
      <label>Confirmed severity
        <select name="severity" required defaultValue="" className="mt-1 block rounded border bg-background p-2">
          <option value="" disabled>Select severity</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </label>
      <button type="submit" className="p-2 font-medium underline">Acknowledge issue</button>
    </form>}
    {drafts === null && <p className="mt-3 text-sm">Notice drafts are unavailable.</p>}
    {!!drafts?.length && <div className="mt-4 border-t pt-3">
      <h3 className="font-semibold">Internal notice drafts</h3>
      <ul className="mt-2 space-y-3 text-sm">{drafts.map((draft) => <li key={draft.id}>
        <p className="capitalize">{draft.status}</p>
        <p>{draft.body}</p>
        {draft.status === "pending" && <form action={review.bind(null, draft.id)}>
          <button type="submit" className="font-medium underline">Mark reviewed</button>
        </form>}
      </li>)}</ul>
    </div>}
    {timeline?.follow_up && <details className="mt-4 border-t border-border pt-3 text-sm">
      <summary className="font-semibold">RTI-style follow-up draft</summary>
      <p className="mt-2 break-words">{timeline.follow_up}</p>
    </details>}
    {!!timeline?.audit.length && <details className="mt-4 border-t border-border pt-3 text-sm">
      <summary className="font-semibold">SLA audit history</summary>
      <ol className="mt-2 space-y-1">{timeline.audit.map((event) => <li key={event.id}>
        <time dateTime={event.recorded_at}>{times.format(new Date(event.recorded_at))} IST</time>
        {" · "}{event.source.replaceAll("_", " ")} {event.operation}
      </li>)}</ol>
    </details>}
  </section>;
}
