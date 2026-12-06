"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/access";
import { statuses } from "@/lib/admin/data";

export type ReportUpdateState = {
  attempt: number;
  error: string;
  status?: string;
  note?: string;
  resolution?: string;
};

export async function linkReportIssue(id: string, _previous: string | null, form: FormData): Promise<string | null> {
  const supabase = await requireAdmin();
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true") return "Issue triage is unavailable.";
  const values = z.object({
    report: z.uuid(),
    issue: z.union([z.uuid(), z.literal("")]),
    reason: z.string().trim().min(1).max(500),
  }).safeParse({ report: id, issue: form.get("issue"), reason: form.get("reason") });
  if (!values.success || form.get("confirm") !== "on") return "Choose an issue, enter a reason, and confirm the action.";

  if (form.get("operation") === "reject") {
    if (!values.data.issue) return "Choose a suggested issue to reject.";
    const { error } = await supabase.rpc("admin_issue_triage_decision", {
      target_report: id, target_issue: values.data.issue, command: "reject", reason: values.data.reason,
    });
    if (error) return "The suggestion could not be rejected. Reload to see current suggestions.";
    redirect("/admin/reports/" + id + "?triage=saved");
  }

  const { error } = await supabase.rpc("admin_link_report_issue", {
    target_report: values.data.report,
    target_issue: values.data.issue || null,
    decision_reason: values.data.reason,
  });
  if (error?.code === "23505") return "This report is already linked. Reload to see its issue.";
  if (error?.code === "22023") return "The selected issue is unavailable. Reload and choose again.";
  if (error) return "The issue link could not be saved.";

  redirect("/admin/reports/" + id + "?issueSaved=1");
}

export async function correctIssueTriage(
  report: string, issue: string, command: "unlink" | "priority", linkId: string, _state: string | null, form: FormData,
) {
  const supabase = await requireAdmin();
  const reason = z.string().trim().min(1).max(500).safeParse(form.get("reason"));
  const priority = z.enum(["automatic", "low", "medium", "high"]).safeParse(form.get("priority"));
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true" || !z.uuid().safeParse(report).success
    || !z.uuid().safeParse(issue).success || !reason.success || form.get("confirm") !== "on"
    || (command === "priority" && !priority.success)) return "Enter a reason and confirm the action.";
  const { error } = await supabase.rpc("admin_issue_triage_decision", {
    target_report: report, target_issue: issue, command, reason: reason.data,
    value: command === "unlink" ? linkId : priority.data,
  });
  if (error) return "This change could not be saved. Reload to check the issue and report link.";
  redirect("/admin/reports/" + report + "?triage=saved");
}

export async function reviewIssueRouting(id: string, issue: string) {
  const supabase = await requireAdmin();
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true"
    || !z.uuid().safeParse(id).success || !z.uuid().safeParse(issue).success) return;

  const link = await supabase.rpc("admin_get_report_issue", { target_report: id });
  if (link.error || link.data !== issue) redirect("/admin/reports/" + id + "?routing=error");
  const { error } = await supabase.rpc("admin_review_issue_routing", { target_issue: issue });
  redirect("/admin/reports/" + id + (error ? "?routing=error" : "?routing=saved"));
}

export async function correctIssueRouting(report: string, issue: string, revision: string, _state: string | null, form: FormData) {
  const supabase = await requireAdmin();
  const fields = z.object({
    report: z.uuid(), issue: z.uuid(), revision: z.string().regex(/^\d+$/),
    ward: z.uuid(), department: z.uuid(), reason: z.string().trim().min(1).max(500),
  }).safeParse({ report, issue, revision, ward: form.get("ward"), department: form.get("department"), reason: form.get("reason") });
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true" || !fields.success || form.get("confirm") !== "on") {
    return "Select a ward and department, enter a reason, and confirm.";
  }
  const link = await supabase.rpc("admin_get_report_issue", { target_report: report });
  if (link.error || link.data !== issue) return "This report’s issue changed. Reload before correcting routing.";
  const result = await supabase.rpc("admin_correct_issue_routing", {
    target_issue: issue, expected_routing: revision, target_ward: fields.data.ward,
    target_department: fields.data.department, reason: fields.data.reason,
  });
  if (result.error?.code === "40001") return "Routing changed. Reload before making a correction.";
  if (result.error) return "Routing could not be corrected. Check that the ward and department are eligible.";
  redirect("/admin/reports/" + report + "?routing=corrected");
}

export async function acknowledgeIssue(id: string, issue: string, form: FormData) {
  const supabase = await requireAdmin();
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true"
    || !z.uuid().safeParse(id).success || !z.uuid().safeParse(issue).success) return;
  const severity = z.enum(["low", "medium", "high"]).safeParse(form.get("severity"));
  const link = await supabase.rpc("admin_get_report_issue", { target_report: id });
  if (!severity.success || link.error || link.data !== issue) redirect("/admin/reports/" + id + "?sla=error");
  const { error } = await supabase.rpc("admin_acknowledge_issue", { target_issue: issue, confirmed_severity: severity.data });
  redirect("/admin/reports/" + id + (error ? "?sla=error" : "?sla=saved"));
}

export async function reviewIssueDraft(id: string, issue: string, draft: string) {
  const supabase = await requireAdmin();
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true" || !z.uuid().safeParse(id).success
    || !z.uuid().safeParse(issue).success || !/^\d{1,19}$/.test(draft)) return;
  const link = await supabase.rpc("admin_get_report_issue", { target_report: id });
  if (link.error || link.data !== issue) redirect("/admin/reports/" + id + "?sla=error");
  const { error } = await supabase.rpc("admin_review_issue_draft", { target_issue: issue, draft_id: draft });
  redirect("/admin/reports/" + id + (error ? "?sla=error" : "?sla=saved"));
}

export async function updateReport(id: string, expected: string, previous: ReportUpdateState | null, form: FormData): Promise<ReportUpdateState> {
  const supabase = await requireAdmin();
  const failed = (error: string): ReportUpdateState => ({
    attempt: (previous?.attempt ?? 0) + 1,
    error,
    status: statuses.safeParse(form.get("status")).data,
    note: typeof form.get("note") === "string" ? String(form.get("note")).slice(0, 2000) : "",
    resolution: typeof form.get("resolution") === "string" ? String(form.get("resolution")).slice(0, 2000) : "",
  });
  const values = z.object({
    id: z.uuid(), expected: statuses, status: statuses,
    note: z.string().trim().max(2000), resolution: z.string().trim().max(2000),
  }).safeParse({ id, expected, status: form.get("status"), note: form.get("note"), resolution: form.get("resolution") });
  if (!values.success) return failed("Check the status and keep each text field under 2,000 characters.");

  const { status, note, resolution } = values.data;
  if (status === "resolved" && expected !== "resolved" && !resolution) return failed("Enter resolution details before marking this report resolved.");
  if (status !== "resolved" && resolution) return failed("Select Resolved to record resolution details.");
  if (status === expected && !note && !resolution) return failed("Change the status or enter a note or resolution.");

  const { error } = await supabase.rpc("admin_update_report", {
    target: id, expected: values.data.expected, next_status: status, admin_note: note, resolution,
  });
  if (error) return failed(error.message === "Report status changed" ? "The report status changed. Reload this page before updating it." : "The report update could not be saved.");

  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard");
  redirect("/admin/reports/" + id + "?saved=1");
}
