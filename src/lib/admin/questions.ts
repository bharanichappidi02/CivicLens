export const civicQuestions = [
  { id: "category", text: "Which category has the most reports?" },
  { id: "areas", text: "Which areas have the most unresolved issues?" },
  { id: "urgent", text: "How many high-severity reports remain unresolved?" },
  { id: "oldest", text: "Which issues have remained open the longest?" },
] as const;

export type CivicAnswer = {
  summary: string;
  figures: { label: string; value: string; reportId?: string }[];
  explanation?: string;
};
