"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { reportCategories } from "@/lib/reports/fields";
import { analysisResultSchema, severityLabels, suggestedReportCategory, type AnalysisResult, type Finding } from "@/lib/reports/intelligence";

export function usePhotoAnalysis(photo: { file: File; url: string } | null, enabled: boolean, provider: "openai" | "gemini") {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{ url: string; attempt: number; result: AnalysisResult }>();
  const current = enabled && photo && settled?.url === photo.url && settled.attempt === attempt ? settled.result : undefined;

  useEffect(() => {
    if (!enabled || !photo || current) return;
    const controller = new AbortController();
    const selected = photo;
    async function analyze() {
      let result: AnalysisResult = { status: "failed", error: "We couldn’t analyze the photo. You can still submit manually." };
      try {
        const response = await fetch("/api/reports/analyze", {
          method: "POST", body: selected.file,
          headers: {
            "Content-Type": selected.file.type || "application/octet-stream",
            "X-CivicLens-Vision-Provider": provider,
          },
          signal: controller.signal,
        });
        const parsed = analysisResultSchema.safeParse(await response.json());
        if (parsed.success) result = parsed.data;
      } catch {
        // An aborted upload is ignored. Other failures use the manual-entry message.
      }
      if (!controller.signal.aborted) setSettled({ url: selected.url, attempt, result });
    }

    void analyze();
    return () => controller.abort();
  }, [enabled, photo, attempt, current, provider]);

  return { result: current, pending: Boolean(enabled && photo && !current), retry: () => setAttempt((count) => count + 1) };
}

export function PhotoAnalysis({ analysis, onApply }: {
  analysis: ReturnType<typeof usePhotoAnalysis>;
  onApply: (findings: Finding) => void;
}) {
  const { pending, result } = analysis;
  if (!pending && !result) return null;

  return (
    <section aria-labelledby="photo-analysis-title" className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 id="photo-analysis-title" className="flex items-center gap-2 font-bold text-primary">
        <Sparkles size={18} aria-hidden="true" /> AI photo review
      </h2>
      {pending && <p role="status" className="text-sm text-muted-foreground">Reviewing your photo. You can still submit manually.</p>}
      {result?.status === "failed" && (
        <>
          <p role="status" className="text-sm text-muted-foreground">{result.error}</p>
          {result.retryable !== false && (
            <button type="button" className={buttonVariants({ variant: "outline", className: "w-fit cursor-pointer" })} onClick={analysis.retry}>Retry analysis</button>
          )}
        </>
      )}
      {result?.status === "completed" && <Findings findings={result.findings} onApply={onApply} />}
    </section>
  );
}

function Findings({ findings, onApply }: { findings: Finding; onApply: (findings: Finding) => void }) {
  const category = suggestedReportCategory(findings.category);

  return (
    <>
      <dl className="grid gap-3 rounded-lg bg-muted/65 p-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Suggested category</dt>
          <dd className="mt-1 font-semibold">{category ? reportCategories[category] : "Unknown"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Suggested severity</dt>
          <dd className="mt-1 font-semibold">{severityLabels[findings.severity]}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Model confidence</dt>
          <dd className="mt-1 font-semibold">{Math.round(findings.confidence * 100)}%</dd>
        </div>
      </dl>
      <div className="text-sm leading-relaxed">
        <h3 className="font-semibold">Suggested description</h3>
        <p className="mt-1 wrap-anywhere">{findings.description}</p>
      </div>
      <div className="text-sm leading-relaxed">
        <h3 className="font-semibold">Visual evidence</h3>
        {findings.visual_evidence.length ? (
          <ul className="ml-5 mt-1 list-disc wrap-anywhere">{findings.visual_evidence.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
        ) : <p className="mt-1 text-muted-foreground">No clear visual evidence.</p>}
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">{findings.severity_reason} This recommendation is based on one photograph and is not a safety assessment.</p>
      {category ? (
        <button type="button" className={buttonVariants({ variant: "outline", className: "w-fit cursor-pointer" })} onClick={() => onApply(findings)}>
          Apply suggestions
        </button>
      ) : <p className="text-sm font-semibold">Choose the issue category and describe what you observed.</p>}
    </>
  );
}
