"use client";

import { useActionState } from "react";

export function IssueCorrectionForm({ save, command }: {
  save: (state: string | null, form: FormData) => Promise<string | null>;
  command: "unlink" | "priority";
}) {
  const [error, action, pending] = useActionState(save, null);
  return <form action={action} className="space-y-2 border-t pt-2">
    {command === "priority" && <label>Priority
      <select name="priority" className="ml-2 rounded border bg-background p-1">
        <option value="automatic">Automatic</option><option value="low">Low</option>
        <option value="medium">Medium</option><option value="high">High</option>
      </select>
    </label>}
    <label className="block">Reason
      <textarea name="reason" required maxLength={500} className="mt-1 block w-full rounded border p-1" />
    </label>
    <label className="flex gap-2"><input type="checkbox" name="confirm" required /> Confirm this change</label>
    {error && <p role="alert">{error}</p>}
    <button type="submit" className="font-medium underline disabled:opacity-60" disabled={pending}>
      {pending ? "Saving…" : command === "unlink" ? "Unlink this report" : "Save priority decision"}
    </button>
  </form>;
}
