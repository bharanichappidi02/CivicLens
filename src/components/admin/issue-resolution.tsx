import { requireAdmin } from "@/lib/admin/access";
import { ResolutionLocation } from "@/components/admin/resolution-location";
import { ReportPhoto } from "@/components/reports/report-photo";
import { panel } from "@/components/admin/workspace";
import { reviewResolution, submitResolution } from "@/app/admin/reports/[id]/resolution-actions";

const feedbackMessages: Record<string, string> = {
  saved: "Evidence submitted for independent review.",
  reviewed: "Review decision saved.",
  invalid: "Check the required details and choose a readable JPEG, PNG, or WebP under 5 MB.",
  duplicate: "Use a different after photo. This evidence may already be attached.",
  "location-required": "Share your location or explain why usable GPS could not be obtained.",
  "gps-accuracy": "The GPS reading was too imprecise. Retry with a better signal.",
  "gps-distance": "The GPS reading and its accuracy margin fall outside the permitted radius.",
  "gps-unavailable": "The original issue has no coordinates. Explain the location limitation in a manual exception.",
  unavailable: "The evidence update could not be saved. Reload to check its status before retrying.",
  busy: "Evidence submission is busy. Try again shortly.",
};

export async function IssueResolution({ issue, report, hasBeforePhoto, feedback }: {
  issue: string; report: string; hasBeforePhoto: boolean; feedback: string | string[] | undefined;
}) {
  const supabase = await requireAdmin();
  const result = await supabase.rpc("admin_get_issue_resolutions", { target_issue: issue });
  if (result.error) return <section className={panel}><p>Resolution evidence is unavailable.</p></section>;

  const attempts = result.data;
  const latest = attempts[0];
  const canSubmit = !latest || latest.verdict === "rejected";
  const message = typeof feedback === "string" && Object.hasOwn(feedbackMessages, feedback) ? feedbackMessages[feedback] : null;

  return <section className={panel}>
    <h2 className="mb-3 text-lg font-semibold">Issue resolution evidence</h2>
    {message && <p role={feedback === "saved" || feedback === "reviewed" ? "status" : "alert"} className="mb-3 text-sm">{message}</p>}
    {canSubmit && (hasBeforePhoto
      ? <form action={submitResolution.bind(null, report, issue, crypto.randomUUID())} className="space-y-3 text-sm">
          <p>Use this report’s attached photo as the before evidence.</p>
          <label className="block">Repair details
            <textarea name="details" required maxLength={2000} className="mt-1 block w-full rounded border p-2" />
          </label>
          <label className="block">After photo
            <input type="file" name="after" required accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full" />
          </label>
          <ResolutionLocation />
          <button type="submit" className="font-medium underline">Submit evidence</button>
        </form>
      : <p className="text-sm">Open a linked report with a before photo to submit evidence.</p>)}
    <ul className="space-y-4">{attempts.map((attempt) => <li key={attempt.id} className="mt-4 space-y-2 border-t pt-3 text-sm">
      <p className="font-semibold">{attempt.verdict === "verified" ? "Verified repair"
        : attempt.verdict === "rejected" ? "Evidence rejected" : "Awaiting independent review"}</p>
      <p className="break-words whitespace-pre-wrap">{attempt.details}</p>
      <time dateTime={attempt.submitted_at}>Submitted {new Date(attempt.submitted_at).toISOString().slice(0, 16).replace("T", " ")} UTC</time>
      {attempt.location_method === "gps" && <p>GPS distance {Math.round(attempt.distance_meters ?? 0)} m.
        Accuracy margin {Math.round(attempt.accuracy_meters ?? 0)} m. Permitted radius {attempt.radius_meters} m.</p>}
      {attempt.location_method === "manual" && <p className="break-words whitespace-pre-wrap">Manual location exception. {attempt.exception_reason}</p>}
      {!attempt.location_method && !attempt.verdict && <p>Reject this earlier submission to request new evidence with location verification.</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
        <figure><figcaption>Before</figcaption><ReportPhoto src={`/api/admin/resolution-evidence?issue=${issue}&attempt=${attempt.id}&side=before`} alt="Issue before the claimed repair" /></figure>
        <figure><figcaption>After</figcaption><ReportPhoto src={`/api/admin/resolution-evidence?issue=${issue}&attempt=${attempt.id}&side=after`} alt="Issue after the claimed repair" /></figure>
      </div>
      {attempt.review_note && <p className="break-words whitespace-pre-wrap">{attempt.review_note}</p>}
      {attempt.can_review && <form action={reviewResolution.bind(null, report, issue, attempt.id)} className="space-y-2">
        <label className="block">Reason for decision
          <textarea name="reason" required maxLength={2000} className="mt-1 block w-full rounded border p-2" />
        </label>
        <div className="flex flex-wrap gap-3">
          <button type="submit" name="outcome" value="verified" disabled={!attempt.location_method} className="font-medium underline disabled:opacity-50">Verify repair and close issue</button>
          <button type="submit" name="outcome" value="rejected" className="font-medium underline">Reject evidence</button>
        </div>
      </form>}
    </li>)}</ul>
  </section>;
}
