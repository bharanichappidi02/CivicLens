"use client";

import { useState } from "react";
import Link from "next/link";
import { civicQuestions, type CivicAnswer } from "@/lib/admin/questions";

export function AssistantForm({ dates }: { dates: { from: string; to: string } }) {
  const [question, setQuestion] = useState<string>(civicQuestions[0].text);
  const [answer, setAnswer] = useState<CivicAnswer>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const control = "mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm";

  return <>
    <form className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-sm" onSubmit={async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setPending(true);
      setError("");
      setAnswer(undefined);
      try {
        const response = await fetch("/api/admin/assistant", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question, dates: { from: form.get("from"), to: form.get("to") } }),
        });
        const data = await response.json();
        if (!response.ok) setError(data.error || "The assistant is unavailable.");
        else setAnswer(data);
      } catch {
        setError("The assistant is unavailable. Try again.");
      } finally {
        setPending(false);
      }
    }}>
      <div className="flex flex-wrap gap-2" aria-label="Suggested questions">
        {civicQuestions.map(({ id, text }) => <button type="button" key={id} aria-pressed={question === text} onClick={() => setQuestion(text)}
          className="rounded-full border border-border px-3 py-1.5 text-sm aria-pressed:bg-muted">{text}</button>)}
      </div>
      <label className="block text-sm font-medium">Question
        <input className={control} value={question} onChange={(event) => setQuestion(event.target.value)} required maxLength={250} />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">From <input className={control} name="from" type="date" defaultValue={dates.from} required /></label>
        <label className="text-sm font-medium">Through <input className={control} name="to" type="date" defaultValue={dates.to} required /></label>
        <button disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Checking reports…" : "Ask assistant"}</button>
      </div>
    </form>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {answer && <section className="rounded-xl border border-border bg-card p-5 shadow-sm" aria-live="polite">
      <h2 className="text-lg font-semibold">Answer</h2>
      <p className="my-3">{answer.summary}</p>
      {answer.explanation && <p className="my-3 text-sm text-muted-foreground">{answer.explanation} <span className="text-xs">(Gemini-assisted explanation)</span></p>}
      {answer.figures.length > 0 && <dl className="divide-y divide-border text-sm">
        {answer.figures.map(({ label, value, reportId }) => <div key={reportId ?? label} className="flex flex-wrap justify-between gap-3 py-2">
          <dt>{reportId ? <Link className="underline" href={"/admin/reports/" + reportId}>{label}</Link> : label}</dt><dd className="font-semibold">{value}</dd>
        </div>)}
      </dl>}
    </section>}
  </>;
}
