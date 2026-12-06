import type { ReportCategory } from "@/lib/reports/fields";

export type ReportStatus = "submitted" | "in_review" | "in_progress" | "resolved";
export type Severity = "low" | "medium" | "high";
export type AnalysisStatus = "not_requested" | "completed" | "failed";
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export type DuplicateCandidate = {
  report_id: string;
  category: ReportCategory;
  status: ReportStatus;
  distance_meters: number;
};

export type ReportRow = {
  id: string;
  reporter_id: string;
  category: ReportCategory;
  description: string;
  location_text: string;
  image_path: string | null;
  status: ReportStatus;
  created_at: string;
  submission_key: string;
  latitude: number | null;
  longitude: number | null;
  location_accuracy_meters: number | null;
  severity: Severity | null;
  analysis_status: AnalysisStatus;
  ai_findings: Json;
  analysis_receipt: string | null;
  analysis_validated_at: string | null;
};

type ReportInsert = Pick<ReportRow, "category" | "description" | "location_text"> &
  Partial<Omit<ReportRow, "category" | "description" | "location_text">>;

type AuditRow = { id: number; report_id: string; actor_id: string | null; created_at: string };
type ReadTable<Row> = { Row: Row; Insert: never; Update: never; Relationships: [] };

export type Database = {
  public: {
    Tables: {
      report_status_history: ReadTable<AuditRow & { previous_status: ReportStatus | null; status: ReportStatus; note: string | null }>;
      report_resolutions: ReadTable<AuditRow & { details: string }>;
      reports: {
        Row: ReportRow;
        Insert: ReportInsert;
        Update: Partial<ReportRow>;
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: {
      admin_issue_triage: { Args: { target_report: string }; Returns: Json };
      admin_issue_triage_decision: {
        Args: { target_report: string; target_issue: string; command: string; reason: string; value?: string };
        Returns: undefined;
      };
      get_public_ward_snapshot: { Args: never; Returns: Json };
      get_public_ward_impact: { Args: never; Returns: Json };
      get_public_issue_heatmap: {
        Args: { first_month: string; last_month: string; issue_category: ReportCategory };
        Returns: Json;
      };
      admin_get_report_issue: { Args: { target_report: string }; Returns: string | null };
      admin_get_issue_routing: {
        Args: { target_issue: string };
        Returns: {
          decision: string; ward_name: string | null; ward_number: string | null;
          corporation_code: string | null; department_name: string | null;
        }[];
      };
      admin_review_issue_routing: { Args: { target_issue: string }; Returns: undefined };
      admin_issue_routing_details: { Args: { target_issue: string }; Returns: Json };
      admin_correct_issue_routing: {
        Args: { target_issue: string; expected_routing: string; target_ward: string; target_department: string; reason: string };
        Returns: undefined;
      };
      admin_acknowledge_issue: { Args: { target_issue: string; confirmed_severity: Severity }; Returns: undefined };
      admin_get_issue_sla: {
        Args: { target_issue: string };
        Returns: { kind: string; due_at: string; attained_at: string | null; breached: boolean; severity: Severity | null }[];
      };
      admin_get_issue_drafts: {
        Args: { target_issue: string };
        Returns: { id: string; body: string; detected_at: string; status: string }[];
      };
      admin_review_issue_draft: { Args: { target_issue: string; draft_id: string }; Returns: undefined };
      admin_sla_timeline: { Args: { target_issue: string }; Returns: Json };
      admin_get_issue_resolutions: {
        Args: { target_issue: string };
        Returns: {
          id: string; before_path: string; after_path: string; details: string; submitted_at: string;
          verdict: "verified" | "rejected" | null; review_note: string | null; reviewed_at: string | null; can_review: boolean;
          location_method: "gps" | "manual" | null; distance_meters: number | null; accuracy_meters: number | null;
          radius_meters: number | null; exception_reason: string | null;
        }[];
      };
      admin_submit_issue_resolution: {
        Args: {
          target_issue: string; attempt: string; source_report: string; repair_details: string;
          before_digest: string; after_digest: string;
          gps_consent: boolean; latitude: number | null; longitude: number | null;
          accuracy_meters: number | null; manual_reason: string | null;
        };
        Returns: undefined;
      };
      admin_review_issue_resolution: {
        Args: { target_issue: string; attempt: string; outcome: "verified" | "rejected"; reason: string };
        Returns: undefined;
      };
      admin_link_report_issue: {
        Args: { target_report: string; target_issue: string | null; decision_reason: string };
        Returns: string;
      };
      admin_suggest_report_issues: {
        Args: { target_report: string };
        Returns: { issue_id: string; anchor_report_id: string; distance_meters: number }[];
      };
      admin_report_metrics: { Args: { since_date?: string; before_date?: string }; Returns: Json };
      is_civic_admin: { Args: never; Returns: boolean };
      admin_update_report: {
        Args: { target: string; expected: ReportStatus; next_status: ReportStatus; admin_note: string; resolution: string };
        Returns: undefined;
      };
      find_possible_report_duplicates: {
        Args: { issue_category: ReportCategory; issue_latitude: number; issue_longitude: number };
        Returns: DuplicateCandidate[];
      };
      has_nearby_report: {
        Args: { issue_category: ReportCategory; issue_latitude: number; issue_longitude: number };
        Returns: boolean;
      };
      submit_trusted_report: {
        Args: { actor: string; submission: Json };
        Returns: undefined;
      };
      acquire_civic_request: { Args: { actor: string; operation_name: string }; Returns: string | null };
      release_civic_request: { Args: { lease: string }; Returns: undefined };
    };
    Enums: {
      report_category: ReportCategory;
      report_status: ReportStatus;
      report_severity: Severity;
      report_analysis_status: AnalysisStatus;
    };
    CompositeTypes: Record<never, never>;
  };
};
