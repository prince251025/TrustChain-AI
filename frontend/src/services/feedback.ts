import { apiRequest } from "./api";
import type {
  CalibrationVersion,
  ErrorAttributionRecord,
  OutcomeRecord,
  OverviewAnalytics,
  SystemSettings,
} from "../types";

export interface FeedbackSubmitPayload {
  decision_id: string;
  actual_outcome: string;
  observation_period_days: number;
  repayment_status: string;
  financial_loss: number;
  feedback_notes: string;
  supporting_evidence_ref?: string;
}

export const feedbackApi = {
  submit: (payload: FeedbackSubmitPayload) =>
    apiRequest<{
      outcome: OutcomeRecord;
      error_attribution: ErrorAttributionRecord | null;
      calibration: CalibrationVersion;
    }>("/feedback", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  list: () => apiRequest<OutcomeRecord[]>("/feedback"),
  listErrors: (params?: { error_category?: string; severity?: string }) => {
    const q = new URLSearchParams();
    if (params?.error_category) q.set("error_category", params.error_category);
    if (params?.severity) q.set("severity", params.severity);
    const qs = q.toString();
    return apiRequest<ErrorAttributionRecord[]>(`/errors${qs ? `?${qs}` : ""}`);
  },
  listCalibration: () => apiRequest<CalibrationVersion[]>("/calibration"),
};

export const analyticsApi = {
  overview: () => apiRequest<OverviewAnalytics>("/analytics/overview"),
  performance: (params?: {
    decision_type?: string;
    min_confidence?: number;
    max_confidence?: number;
    outcome?: string;
    conflict_severity?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.decision_type) q.set("decision_type", params.decision_type);
    if (params?.min_confidence !== undefined) q.set("min_confidence", String(params.min_confidence));
    if (params?.max_confidence !== undefined) q.set("max_confidence", String(params.max_confidence));
    if (params?.outcome) q.set("outcome", params.outcome);
    if (params?.conflict_severity) q.set("conflict_severity", params.conflict_severity);
    const qs = q.toString();
    return apiRequest<Record<string, unknown>>(`/analytics/performance${qs ? `?${qs}` : ""}`);
  },
};

export const demoApi = {
  load: (runDecisions = true) =>
    apiRequest<{ applications_created: number; decisions_generated: number; outcomes_recorded: number; message: string }>(
      `/demo/load?run_decisions=${runDecisions}`,
      { method: "POST" }
    ),
  runAll: () =>
    apiRequest<{ decisions_generated: number; message: string }>("/demo/run-all", { method: "POST" }),
  clear: () =>
    apiRequest<{ deleted_applications: number; message: string }>("/demo/clear", { method: "DELETE" }),
};

export const settingsApi = {
  get: () => apiRequest<SystemSettings>("/settings"),
  update: (payload: Partial<SystemSettings>) =>
    apiRequest<SystemSettings>("/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
