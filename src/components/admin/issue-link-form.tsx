"use client";

import { useActionState } from "react";
import { buttonVariants } from "@/components/ui/button";

export function IssueLinkForm({ save, suggestions, category, radius }: {
  save: (previous: string | null, form: FormData) => Promise<string | null>;
  suggestions: { issue_id: string; distance_meters: number }[];
  category: string;
  radius?: number;
}) {
  const [error, action, pending] = useActionState(save, null);
  return (
    <form action={action} className="space-y-3 text-sm">
      <p>Unlinked report · {category}{radius && ` · Matching within ${radius} m`}</p>
      <label className="block">
        Issue
        <select name="issue" className="mt-1 block w-full rounded border bg-background p-2">
          <option value="">Create an issue</option>
          {suggestions.map((issue) => (
            <option value={issue.issue_id} key={issue.issue_id}>
              {issue.issue_id.slice(0, 8)} · {issue.distance_meters} m away
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Reason
        <textarea name="reason" required maxLength={500} className="mt-1 block w-full rounded border p-2" />
      </label>
      <label className="flex gap-2"><input type="checkbox" name="confirm" required /> Confirm this decision</label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" name="operation" value="link" className={buttonVariants({ className: "disabled:opacity-60" })} disabled={pending}>
        {pending ? "Saving…" : "Confirm link or create issue"}
      </button>
      {suggestions.length > 0 && <button type="submit" name="operation" value="reject" className={buttonVariants({ variant: "outline" })} disabled={pending}>Reject selected suggestion</button>}
    </form>
  );
}
