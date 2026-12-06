import "server-only";

import { z } from "zod";
import { getMetrics, label } from "./data";
import type { CivicAnswer } from "./questions";

type Metrics = Awaited<ReturnType<typeof getMetrics>>;

export function answerQuestion(question: string, metrics: Metrics) {
  const answer: CivicAnswer = { summary: "", figures: [] };
  let aggregate: Record<string, unknown>;
  let explanations: string[];

  if (/longest|oldest|earliest/.test(question)) {
    answer.summary = metrics.oldest.length ? "These unresolved reports have the earliest submission dates in the selected range." : "No unresolved reports were submitted in the selected range.";
    answer.figures = metrics.oldest.map((row) => ({
      label: label(row.category), value: row.created_at.slice(0, 10) + " (UTC)", reportId: row.id,
    }));
    aggregate = { unresolved: metrics.unresolved, listedCount: metrics.oldest.length };
    explanations = [
      "Submission age helps identify reports that have been waiting for attention.",
      "Review the oldest submissions alongside current severity when prioritizing follow-up.",
    ];
  } else if (/high[\s-]+severity|urgent/.test(question)) {
    answer.summary = metrics.urgent.toLocaleString() + " high-severity reports remain unresolved.";
    answer.figures = [
      { label: "Unresolved high severity", value: metrics.urgent.toLocaleString() },
      { label: "All high severity", value: metrics.high.toLocaleString() },
      { label: "All unresolved", value: metrics.unresolved.toLocaleString() },
    ];
    aggregate = { unresolvedHighSeverity: metrics.urgent, highSeverity: metrics.high, unresolved: metrics.unresolved };
    explanations = [
      "The unresolved high-severity count combines current status and current severity.",
      "Use the unresolved high-severity count alongside the overall unresolved workload.",
    ];
  } else if (/\bareas?\b|hotspots?|geographic|\bwhere\b|neighbou?rhood/.test(question)) {
    answer.summary = metrics.hotspots.length ? "These approximate coordinate areas have the most unresolved reports with coordinates." : "No unresolved reports with coordinates were submitted in the selected range.";
    answer.figures = metrics.hotspots.map(({ lat, lng, count }) => ({
      label: lat.toFixed(2) + ", " + lng.toFixed(2), value: count.toLocaleString(),
    }));
    aggregate = { reportedAreaCounts: metrics.hotspots.filter(({ count }) => count >= 3).map(({ count }) => count) };
    explanations = [
      "The area comparison covers reports with coordinates and uses approximate geographic grouping.",
      "Several unresolved reports in the same area can help guide a geographic review.",
    ];
  } else if (/categor|most common/.test(question)) {
    const ranking = Object.entries(metrics.categories).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const leaders = ranking.filter(([, count]) => count === ranking[0][1]);
    answer.summary = leaders.length
      ? "Top " + (leaders.length === 1 ? "category" : "categories") + " · " + leaders.map(([key]) => label(key)).join(", ") + " (" + leaders[0][1].toLocaleString() + (leaders.length === 1 ? " reports)." : " reports each).")
      : "No reports were submitted in the selected range.";
    answer.figures = ranking.map(([key, count]) => ({ label: label(key), value: count.toLocaleString() }));
    aggregate = { categoryCounts: metrics.categories };
    explanations = [
      "Category counts describe the mix of reports submitted during the selected period.",
      "The category distribution can help identify where to focus a review of recent submissions.",
    ];
  } else {
    return null;
  }
  return { answer, aggregate, explanations };
}

const geminiResponse = z.object({
  candidates: z.array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })) }) })),
});

export async function explainAggregate(aggregate: Record<string, unknown>, explanations: string[]) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_ASSISTANT_MODEL?.trim() || "gemini-3.1-flash-lite";
  if (!apiKey || !/^[a-z0-9.-]+$/i.test(model)) return;

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "Explain the supplied CivicLens aggregate by selecting its most relevant approved explanation. Reply with exactly one supplied explanation verbatim. Use no other text." }] },
        contents: [{ parts: [{ text: JSON.stringify({ aggregate, explanations }) }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 256 },
      }),
    });
    if (!response.ok) return;
    const parsed = geminiResponse.parse(await response.json());
    const selection = parsed.candidates[0]?.content.parts.filter((part) => !part.thought).map(({ text }) => text ?? "").join("").trim();
    return explanations.find((explanation) => explanation === selection);
  } catch {
    return;
  }
}
