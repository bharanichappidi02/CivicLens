"use client";

import { useActionState } from "react";
import { reportStatusLabels } from "@/lib/reports/fields";
import type { ReportStatus } from "@/lib/supabase/database.types";
import type { ReportUpdateState } from "@/app/admin/reports/[id]/actions";

export function UpdateForm({ status, save }: {
  status: ReportStatus;
  save: (previous: ReportUpdateState | null, form: FormData) => Promise<ReportUpdateState>;
}) {
  const [state, action, pending] = useActionState(save, null);
  const control = "mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm";

  return <form action={action} className="space-y-4">
    <fieldset key={state?.attempt ?? 0} disabled={pending} className="space-y-4">
      <div>
        <label htmlFor="admin-report-status" className="block text-sm font-medium">Status</label>
        <select id="admin-report-status" name="status" className={control} defaultValue={state?.status ?? status}>
          {Object.entries(reportStatusLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </div>
      <label className="block text-sm font-medium">Administrative note
        <textarea name="note" className={control} rows={3} maxLength={2000} defaultValue={state?.note} />
      </label>
      <label className="block text-sm font-medium">Resolution details
        <span className="mt-1 block text-xs font-normal text-muted-foreground">Required when moving a report to Resolved.</span>
        <textarea name="resolution" className={control} rows={3} maxLength={2000} defaultValue={state?.resolution} />
      </label>
    </fieldset>
    {state && <p role="alert" className="text-sm text-red-800">{state.error}</p>}
    <button disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Save update"}</button>
  </form>;
}
