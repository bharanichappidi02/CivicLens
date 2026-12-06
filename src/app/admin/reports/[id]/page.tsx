import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/access";
import { label } from "@/lib/admin/data";
import { Heading, panel } from "@/components/admin/workspace";
import { UpdateForm } from "@/components/admin/update-form";
import { IssueLinkForm } from "@/components/admin/issue-link-form";
import { IssueCorrectionForm } from "@/components/admin/issue-correction-form";
import { RoutingCorrectionForm } from "@/components/admin/routing-correction-form";
import { IssueSla } from "@/components/admin/issue-sla";
import { IssueResolution } from "@/components/admin/issue-resolution";
import { ReportPhoto } from "@/components/reports/report-photo";
import { reportImageBucket } from "@/lib/reports/fields";
import { findingSchema } from "@/lib/reports/intelligence";
import { acknowledgeIssue, correctIssueRouting, correctIssueTriage, linkReportIssue, reviewIssueDraft, reviewIssueRouting, updateReport } from "./actions";

const routingOption = z.object({ id: z.uuid(), label: z.string() });
const routingDetailsSchema = z.object({
  can_correct: z.boolean(),
  wards: z.array(routingOption),
  departments: z.array(routingOption.extend({ ward_id: z.uuid() })),
  history: z.array(z.object({ id: z.string(), at: z.string(), reason: z.string().nullable(),
    actor_id: z.string().nullable(), decision: z.string(), ward: z.string().nullable(),
    department: z.string().nullable(), demonstration: z.boolean() })),
});

const triageSchema = z.object({
  radius: z.number().nullable(),
  membership: z.object({
    link_id: z.string(), linked_at: z.string(), link_reason: z.string(),
    can_unlink: z.boolean(), can_override: z.boolean(), reports: z.array(z.uuid()),
    summary: z.object({ affected: z.number(), severity: z.string().nullable(), priority: z.string(), override: z.string().nullable() }),
  }).nullable(),
  history: z.array(z.object({
    id: z.string(), kind: z.string(), reason: z.string(), occurred_at: z.string(), actor_id: z.string().nullable(),
  })),
});

const routingReasons: Record<string, string> = {
  unlocated: "The issue anchor has no coordinates.",
  boundaries_unavailable: "No approved ward boundaries are active.",
  outside_coverage: "The issue is outside active ward coverage.",
  ambiguous_ward: "The location sits on a ward boundary or matches multiple wards.",
  ward_unverified: "The ward needs operational verification.",
  rule_missing: "No approved routing rule matches this issue.",
  rule_conflict: "Multiple routing rules have equal precedence.",
  department_unverified: "The matching department is inactive or unverified.",
};

export default async function DetailPage({ params, searchParams }: PageProps<"/admin/reports/[id]">) {
  const supabase = await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { data: report, error } = await supabase.from("reports")
    .select("id,category,status,severity,created_at,description,location_text,image_path,latitude,longitude,analysis_status,ai_findings,analysis_validated_at")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("The report could not be loaded.");
  if (!report) notFound();

  const [history, resolutions, photo, duplicates, issue] = await Promise.all([
    supabase.from("report_status_history").select("id,created_at,status,previous_status,note").eq("report_id", id).order("id", { ascending: false }),
    supabase.from("report_resolutions").select("id,created_at,details").eq("report_id", id).order("id", { ascending: false }),
    report.image_path ? supabase.storage.from(reportImageBucket).createSignedUrl(report.image_path, 300) : null,
    report.latitude !== null && report.longitude !== null
      ? supabase.rpc("find_possible_report_duplicates", {
          issue_category: report.category, issue_latitude: report.latitude, issue_longitude: report.longitude,
        })
      : null,
    process.env.CIVICLENS_ISSUE_TRIAGE === "true" ? supabase.rpc("admin_get_report_issue", { target_report: id }) : null,
  ]);
  if (history.error || resolutions.error) throw new Error("The report audit trail could not be loaded.");
  const finding = findingSchema.safeParse(report.ai_findings).data;
  const candidates = duplicates?.data?.filter((candidate) => candidate.report_id !== id);
  const [suggestions, triageResult] = await Promise.all([
    issue && !issue.error && !issue.data ? supabase.rpc("admin_suggest_report_issues", { target_report: id }) : null,
    issue && !issue.error ? supabase.rpc("admin_issue_triage", { target_report: id }) : null,
  ]);
  const triage = triageSchema.safeParse(triageResult?.data).data;
  const [routing, sla, drafts, routingDetailsResult, slaTimeline] = issue?.data
    ? await Promise.all([
        supabase.rpc("admin_get_issue_routing", { target_issue: issue.data }),
        supabase.rpc("admin_get_issue_sla", { target_issue: issue.data }),
        supabase.rpc("admin_get_issue_drafts", { target_issue: issue.data }),
        supabase.rpc("admin_issue_routing_details", { target_issue: issue.data }),
        supabase.rpc("admin_sla_timeline", { target_issue: issue.data }),
      ])
    : [null, null, null, null, null];
  const assignment = routing?.data?.[0];
  const routingDetails = routingDetailsSchema.safeParse(routingDetailsResult?.data).data;
  const latestRouting = routingDetails?.history[0];
  const query = await searchParams;

  return <>
    <Link href="/admin/reports" className="text-sm font-medium underline">← All reports</Link>
    <Heading title={label(report.category)}>{report.location_text} · {label(report.status)} · {label(report.severity ?? "unrated")} severity</Heading>
    {query.saved === "1" && <p className="rounded-lg bg-muted p-3 text-sm" role="status">Report update saved.</p>}
    {query.issueSaved === "1" && <p className="rounded-lg bg-muted p-3 text-sm" role="status">Issue link saved.</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-5">
        {issue && <section className={panel}>
          <h2 className="mb-3 text-lg font-semibold">Shared issue</h2>
          {query.triage === "saved" && <p role="status">Triage decision saved.</p>}
          {issue.error ? <p>Issue triage is unavailable.</p> : issue.data
            ? <div className="space-y-2 text-sm">
              <p className="break-all">{issue.data}</p>
              {triage?.membership && <>
                <p>Linked · {triage.membership.summary.affected} distinct reporting accounts</p>
                <p className="break-words">Linked {triage.membership.linked_at.slice(0, 10)} · {triage.membership.link_reason}</p>
                <p>Severity {label(triage.membership.summary.severity ?? "unrated")} · Priority {label(triage.membership.summary.priority)}
                  {triage.membership.summary.override && " · Staff override"}</p>
                <ul className="space-y-1">{triage.membership.reports.map((reportId) =>
                  <li key={reportId}><Link className="underline" href={`/admin/reports/${reportId}`}>Report {reportId.slice(0, 8)}</Link></li>)}</ul>
                {triage.membership.can_override && <IssueCorrectionForm command="priority"
                  save={correctIssueTriage.bind(null, id, issue.data, "priority", triage.membership.link_id)} />}
                {triage.membership.can_unlink && <IssueCorrectionForm command="unlink"
                  save={correctIssueTriage.bind(null, id, issue.data, "unlink", triage.membership.link_id)} />}
              </>}
              {assignment?.ward_name && <p>Ward {assignment.ward_number} · {assignment.ward_name} · {assignment.corporation_code}</p>}
              {routing?.error ? <p>Routing details are unavailable.</p> : assignment?.department_name
                ? <p>CivicLens assignment · {assignment.department_name}</p>
                : <p>Manual triage. {assignment ? routingReasons[assignment.decision] : "Routing has yet to be evaluated."}</p>}
              {query.routing === "saved" && <p role="status">Routing evaluation saved.</p>}
              {query.routing === "corrected" && <p role="status">Routing correction saved.</p>}
              {query.routing === "error" && <p role="alert">Routing could not be evaluated.</p>}
              {latestRouting?.demonstration && <p>Demonstration boundaries · non-official</p>}
              {latestRouting?.reason && <p className="break-words">Staff correction · {latestRouting.reason}</p>}
              {routingDetails?.can_correct && latestRouting && routingDetails.departments.length > 0 &&
                <RoutingCorrectionForm wards={routingDetails.wards} departments={routingDetails.departments}
                  save={correctIssueRouting.bind(null, id, issue.data, latestRouting.id)} />}
              {!!routingDetails?.history.length && <details>
                <summary>Routing history</summary>
                <ul className="mt-2 space-y-2">{routingDetails.history.map((event) => <li key={event.id}>
                  <time dateTime={event.at}>{event.at.slice(0, 19).replace("T", " ")} UTC</time>
                  {" · "}{label(event.decision.replaceAll("_", " "))}
                  {event.ward && ` · ${event.ward}`}{event.department && ` · ${event.department}`}
                  {event.demonstration && " · Non-official"}
                  {event.reason && <p className="break-words">{event.reason}</p>}
                  {event.actor_id && <p>Staff account {event.actor_id.slice(0, 8)}</p>}
                </li>)}</ul>
              </details>}
              <form action={reviewIssueRouting.bind(null, id, issue.data)}>
                <button type="submit" className="font-medium underline">Evaluate routing</button>
              </form>
            </div>
            : <>
              {suggestions?.error && <p className="mb-2 text-sm">Nearby issue suggestions are unavailable.</p>}
              {suggestions?.data?.map((candidate) => <p className="mb-2 text-sm" key={candidate.issue_id}>
                <Link className="underline" href={`/admin/reports/${candidate.anchor_report_id}`}>Review anchor report</Link>
                { ` · ${label(report.category)} · ${candidate.distance_meters} m · ${candidate.issue_id.slice(0, 8)}`}
              </p>)}
              <IssueLinkForm save={linkReportIssue.bind(null, id)} suggestions={suggestions?.data ?? []}
                category={label(report.category)} radius={triage?.radius ?? undefined} />
            </>}
          {!!triage?.history.length && <details className="mt-3 text-sm">
            <summary>Recent triage decisions</summary>
            <ol className="mt-2 space-y-2">{triage.history.map((event) => <li key={event.id}>
              <p>{label(event.kind.replaceAll("_", " "))} · <time dateTime={event.occurred_at}>{event.occurred_at.slice(0, 19).replace("T", " ")} UTC</time></p>
              {event.actor_id && <p>Staff account {event.actor_id.slice(0, 8)}</p>}
              <p className="break-words">{event.reason}</p>
            </li>)}</ol>
          </details>}
        </section>}
        {issue?.data && sla?.data && <IssueSla milestones={sla.data} drafts={drafts?.data ?? null} timeline={slaTimeline?.data}
          acknowledge={acknowledgeIssue.bind(null, id, issue.data)}
          review={reviewIssueDraft.bind(null, id, issue.data)} feedback={query.sla} />}
        {issue?.data && <IssueResolution issue={issue.data} report={id} hasBeforePhoto={!!report.image_path} feedback={query.resolution} />}
        <section className={panel}>
          <h2 className="mb-3 text-lg font-semibold">Citizen submission</h2>
          <p className="mb-3 break-words whitespace-pre-wrap">{report.description}</p>
          <p className="mb-4 text-sm text-muted-foreground">Submitted {report.created_at.slice(0, 10)} (UTC)</p>
          {report.image_path ? <ReportPhoto src={photo?.data?.signedUrl} /> : <p className="text-sm text-muted-foreground">No photo attached.</p>}
        </section>
        <section className={panel}>
          <h2 className="mb-3 text-lg font-semibold">AI photo analysis</h2>
          {report.analysis_validated_at
            ? <p className="mb-2 text-sm">CivicLens validated the analysis receipt associated with this photo.</p>
            : report.analysis_status !== "not_requested" && <p className="mb-2 text-sm">Historical analysis · provenance unverified.</p>}
          {finding ? <div className="space-y-2 text-sm">
            <p>{finding.description}</p>
            <p>Suggested category {label(finding.category)} · Confidence {Math.round(finding.confidence * 100)}%</p>
            <p>Suggested severity {label(finding.severity)}. {finding.severity_reason}</p>
            <ul className="list-disc pl-5">{finding.visual_evidence.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </div> : <p className="text-sm text-muted-foreground">Analysis {label(report.analysis_status.replaceAll("_", " ")).toLowerCase()}.</p>}
        </section>
        <section className={panel}>
          <h2 className="mb-3 text-lg font-semibold">Possible duplicates</h2>
          {duplicates?.error ? <p>Duplicate lookup is unavailable.</p> : candidates?.length ? <ul className="space-y-2">
            {candidates.map((candidate) => <li key={candidate.report_id}><Link className="underline" href={"/admin/reports/" + candidate.report_id}>
              {label(candidate.category)} · {label(candidate.status)} · approx. {candidate.distance_meters} m
            </Link></li>)}
          </ul> : <p className="text-sm text-muted-foreground">{duplicates ? "No nearby recent candidates." : "Coordinates are needed for nearby matching."}</p>}
        </section>
      </div>
      <div className="min-w-0 space-y-5">
        <section className={panel}><h2 className="mb-3 text-lg font-semibold">Update report</h2>
          <UpdateForm key={history.data[0]?.id ?? id} status={report.status} save={updateReport.bind(null, id, report.status)} />
        </section>
        <section className={panel}><h2 className="mb-3 text-lg font-semibold">Status history and notes</h2>
          <ol className="space-y-4 text-sm">{history.data.map((event) => <li key={event.id} className="border-l-2 border-border pl-3">
            <p className="font-semibold">{event.previous_status === event.status ? "Administrative update" : [event.previous_status, event.status].filter(Boolean).map((status) => label(status!)).join(" → ")}</p>
            <time className="text-muted-foreground" dateTime={event.created_at}>{event.created_at.slice(0, 19).replace("T", " ")} UTC</time>
            {event.note && <p className="mt-1 break-words whitespace-pre-wrap">{event.note}</p>}
          </li>)}</ol>
        </section>
        <section className={panel}><h2 className="mb-3 text-lg font-semibold">Resolutions</h2>
          {resolutions.data.length ? <ol className="space-y-3 text-sm">{resolutions.data.map((entry) => <li key={entry.id}>
            <time className="text-muted-foreground" dateTime={entry.created_at}>{entry.created_at.slice(0, 10)} UTC</time>
            <p className="break-words whitespace-pre-wrap">{entry.details}</p>
          </li>)}</ol> : <p className="text-sm text-muted-foreground">No resolution recorded.</p>}
        </section>
      </div>
    </div>
  </>;
}
