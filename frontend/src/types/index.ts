export type DecisionResult = "APPROVE" | "REJECT" | "NEEDS_REVIEW";
export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW";
export type VerificationStatus = "UPLOADED" | "PARSED" | "VALIDATED" | "INDEPENDENTLY_VERIFIED";
export type ConflictSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type ActualOutcomeType = "SUCCESS" | "FAILURE" | "PARTIAL_SUCCESS" | "PENDING" | "UNKNOWN";

export interface Application {
  id: string;
  application_code: string;
  applicant_name: string;
  requested_amount: number;
  monthly_income: number;
  employment_type: string;
  employment_duration_months: number;
  credit_score: number;
  existing_debt: number;
  previous_repayment_status: string;
  application_date: string;
  status: string;
  is_demo: boolean;
  demo_scenario?: string | null;
  created_at: string;
  updated_at: string;
  evidence_count: number;
  latest_decision_id?: string | null;
  latest_decision_result?: DecisionResult | null;
}

export interface ExtractedFact {
  key: string;
  value: unknown;
  unit?: string | null;
  raw_text?: string | null;
  fact_type: "OBSERVED" | "INFERRED" | "UNVERIFIED_CLAIM";
  confidence: number;
}

export interface EvidenceItem {
  id: string;
  application_id: string;
  category: string;
  source_name: string;
  source_type: string;
  file_name?: string | null;
  file_size?: number | null;
  file_hash_sha256?: string | null;
  mime_type?: string | null;
  verification_status: VerificationStatus;
  fact_type: string;
  reliability_score: number;
  extraction_confidence: number;
  reliability_breakdown_json: Record<string, unknown>;
  extracted_facts_json: ExtractedFact[];
  original_value_summary: string;
  normalized_value_summary: string;
  document_date?: string | null;
  upload_timestamp: string;
  metadata_json: Record<string, unknown>;
  is_demo: boolean;
}

export interface ConflictItem {
  id: string;
  application_id: string;
  decision_id?: string | null;
  evidence_ids_json: string[];
  conflict_category: string;
  severity: ConflictSeverity;
  title: string;
  explanation: string;
  potential_impact: string;
  resolution_status: string;
  recommended_action: string;
  details_json: Record<string, unknown>;
  created_at: string;
}

export interface ConfidenceFactor {
  factor: string;
  weight_max?: number;
  score?: number;
  penalty?: number;
  detail: string;
}

export interface ConfidenceBreakdown {
  positive_contributions: ConfidenceFactor[];
  deductions: ConfidenceFactor[];
  gross_score: number;
  raw_uncalibrated_score: number;
  calibrated_score?: number | null;
  final_score: number;
  thresholds: { high: number; medium: number };
  calibration_note: string;
  disclaimer: string;
}

export interface PolicyEvaluation {
  policy_id: string;
  policy_code: string;
  name: string;
  description: string;
  condition: string;
  severity: "MANDATORY" | "WARNING";
  status: string;
  result: "PASS" | "FAIL" | "WARNING" | "NOT_EVALUATED";
  explanation: string;
  version: number;
}

export interface Decision {
  id: string;
  application_id: string;
  applicant_name?: string | null;
  application_code?: string | null;
  requested_amount?: number | null;
  result: DecisionResult;
  confidence_score: number;
  confidence_level: ConfidenceLevel;
  calibration_status: string;
  calibrated_confidence?: number | null;
  confidence_breakdown_json: ConfidenceBreakdown;
  reasoning_factors_json: Array<{ title: string; impact: string; detail: string }>;
  missing_information_json: Array<{
    field_or_category: string;
    severity: string;
    description: string;
    impact: string;
    recommended_action: string;
  }>;
  policy_evaluations_json: PolicyEvaluation[];
  risk_indicators_json: Array<{ indicator: string; severity: string; detail: string }>;
  recommended_actions_json: string[];
  uncertainty_json: string[];
  explanation: string;
  llm_enhanced: boolean;
  model_version: string;
  policy_version_snapshot: string;
  calibration_version_id?: string | null;
  is_demo: boolean;
  created_at: string;
  conflicts_count: number;
  evidence_count: number;
  latest_outcome?: string | null;
}

export interface AuditRecord {
  id: string;
  decision_id: string;
  application_id: string;
  sequence_number: number;
  event_type: string;
  previous_hash: string;
  record_hash: string;
  payload_json: Record<string, unknown>;
  created_at: string;
}

export interface AuditVerification {
  audit_id: string;
  decision_id: string;
  record_hash_valid: boolean;
  chain_link_valid: boolean;
  overall_valid: boolean;
  sequence_number: number;
  stored_hash: string;
  recomputed_hash: string;
  previous_hash: string;
  expected_previous_hash: string;
  verification_timestamp: string;
  limitations_note: string;
  details: string;
}

export interface OutcomeRecord {
  id: string;
  decision_id: string;
  actual_outcome: ActualOutcomeType;
  outcome_date: string;
  observation_period_days: number;
  repayment_status: string;
  financial_loss: number;
  feedback_notes: string;
  supporting_evidence_ref?: string | null;
  prediction_correct?: boolean | null;
  eligible_for_learning: boolean;
  is_demo: boolean;
  created_at: string;
  predicted_result?: string | null;
  predicted_confidence?: number | null;
  applicant_name?: string | null;
  application_code?: string | null;
}

export interface ErrorAttributionRecord {
  id: string;
  decision_id: string;
  outcome_id: string;
  expected_result: string;
  actual_result: string;
  error_category: string;
  attribution_certainty: "CONFIRMED" | "HYPOTHESIS" | "INSUFFICIENT_EVIDENCE";
  severity: ConflictSeverity;
  supporting_evidence_json: Array<Record<string, unknown>>;
  likely_root_cause: string;
  explanation: string;
  recommended_corrective_action: string;
  is_demo: boolean;
  created_at: string;
  applicant_name?: string | null;
  application_code?: string | null;
}

export interface CalibrationVersion {
  id: string;
  version_tag: string;
  sample_count: number;
  brier_score?: number | null;
  expected_calibration_error?: number | null;
  accuracy?: number | null;
  reliability_bins_json: Array<{
    bin: string;
    count: number;
    avg_predicted_confidence: number | null;
    observed_accuracy: number | null;
    gap: number | null;
  }>;
  calibration_params_json: Record<string, unknown>;
  status: string;
  notes: string;
  activated_at: string;
}

export interface Policy {
  id: string;
  policy_code: string;
  name: string;
  description: string;
  rule_type: string;
  condition_text: string;
  threshold_config_json: Record<string, unknown>;
  severity: "MANDATORY" | "WARNING";
  is_active: boolean;
  version: number;
  updated_at: string;
}

export interface SystemSettings {
  confidence_high_threshold: number;
  confidence_medium_threshold: number;
  calibration_min_samples: number;
  auto_review_on_high_conflict: boolean;
  demo_mode: boolean;
  llm_enabled: boolean;
  llm_provider: string;
  database_dialect: string;
}

export interface OverviewAnalytics {
  kpis: {
    total_decisions: number;
    approved_decisions: number;
    rejected_decisions: number;
    needs_review_decisions: number;
    evidence_conflicts_detected: number;
    missing_information_alerts: number;
    average_confidence: number;
    prediction_accuracy: number | null;
    matured_outcomes_count: number;
    pending_outcome_feedback: number;
    total_evidence_items: number;
  };
  calibration_status: string;
  confidence_distribution: Array<{ range: string; count: number }>;
  decision_trends: Array<{ date: string; APPROVE: number; REJECT: number; NEEDS_REVIEW: number; total: number }>;
  outcome_breakdown: Array<{ outcome: string; count: number }>;
  recent_decisions: Array<{
    id: string;
    application_id: string;
    application_code: string;
    applicant_name: string;
    requested_amount: number;
    result: DecisionResult;
    confidence_score: number;
    confidence_level: ConfidenceLevel;
    is_demo: boolean;
    created_at: string;
  }>;
  recent_audit_events: Array<{
    audit_id: string;
    decision_id: string;
    sequence_number: number;
    event_type: string;
    record_hash: string;
    created_at: string;
  }>;
}

export interface GraphPayload {
  decision_id: string;
  application_code: string;
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: Record<string, unknown>;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    type: string;
    label: string;
    data: { edgeType: string; highlight: string };
  }>;
  stats: {
    total_nodes: number;
    total_edges: number;
    node_types: string[];
    edge_types: string[];
  };
}
