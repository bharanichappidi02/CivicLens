export const reportCategories = {
  pothole: "Potholes",
  garbage_accumulation: "Garbage accumulation",
  broken_streetlight: "Broken streetlights",
  water_leakage: "Water leakage",
} as const;

export type ReportCategory = keyof typeof reportCategories;

export const reportStatusLabels = {
  submitted: "Submitted",
  in_review: "In review",
  in_progress: "In progress",
  resolved: "Resolved",
} as const;

export const reportImageBucket = "report-images";
export const maxPhotoBytes = 5 * 1024 * 1024;
export const photoExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export type PhotoType = keyof typeof photoExtensions;

export function isPhotoType(value: string): value is PhotoType {
  return Object.hasOwn(photoExtensions, value);
}

export type ReportFormState = {
  error?: string;
  fields?: Partial<Record<"category" | "description" | "location" | "photo" | "coordinates" | "severity", string>>;
};
