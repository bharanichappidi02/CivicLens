"use client";

import { useActionState, useState } from "react";

type Option = { id: string; label: string };

export function RoutingCorrectionForm({ wards, departments, save }: {
  wards: Option[];
  departments: (Option & { ward_id: string })[];
  save: (state: string | null, data: FormData) => Promise<string | null>;
}) {
  const [ward, selectWard] = useState("");
  const [error, action, pending] = useActionState(save, null);
  const eligible = departments.filter((department) => department.ward_id === ward);
  return <details className="border-t pt-2">
    <summary>Correct ward or department</summary>
    <form action={action} className="mt-2 space-y-2">
      <label className="block">Ward
        <select className="ml-2 rounded border bg-background p-1" name="ward" required value={ward}
          onChange={(event) => selectWard(event.target.value)}>
          <option value="">Choose a verified ward</option>
          {wards.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      <label className="block">Department
        <select key={ward} className="ml-2 rounded border bg-background p-1" name="department" required disabled={!eligible.length}>
          <option value="">Choose an approved department</option>
          {eligible.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      <label className="block">Reason
        <textarea className="mt-1 block w-full rounded border p-1" name="reason" required maxLength={500} />
      </label>
      <label className="flex gap-2"><input type="checkbox" name="confirm" required /> Confirm routing correction</label>
      {error && <p role="alert">{error}</p>}
      <button className="font-medium underline disabled:opacity-60" disabled={pending || !eligible.length}>
        {pending ? "Saving…" : "Save correction"}
      </button>
    </form>
  </details>;
}
