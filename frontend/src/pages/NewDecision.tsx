import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileText,
  Loader2,
  Play,
  ShieldAlert,
  Upload,
  UserCheck,
  AlertTriangle,
  GitBranch,
  FileCheck2,
} from "lucide-react";
import { applicationsApi } from "../services/applications";
import { evidenceApi } from "../services/evidence";
import { decisionsApi } from "../services/decisions";
import type { Application, Decision, EvidenceItem } from "../types";
import { StatusBadge } from "../components/common/StatusBadge";
import { ConfidenceBreakdownCard } from "../components/decisions/ConfidenceBreakdownCard";
import { formatBytes, formatINR, truncateHash } from "../utils/formatters";

const PIPELINE_STAGES = [
  "Collecting evidence",
  "Extracting information",
  "Checking source reliability",
  "Detecting conflicts",
  "Evaluating missing information",
  "Applying policies",
  "Calculating confidence",
  "Generating decision",
  "Creating audit trail",
];

export const NewDecision: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState({
    applicant_name: "",
    application_code: "",
    requested_amount: "500000",
    monthly_income: "50000",
    employment_type: "SALARIED",
    employment_duration_months: "24",
    credit_score: "780",
    existing_debt: "100000",
    previous_repayment_status: "SUCCESSFUL",
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [creatingApp, setCreatingApp] = useState(false);
  const [application, setApplication] = useState<Application | null>(null);

  const [evidenceList, setEvidenceList] = useState<EvidenceItem[]>([]);
  const [uploadCategory, setUploadCategory] = useState("FINANCIAL");
  const [uploadSourceName, setUploadSourceName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [activeStageIdx, setActiveStageIdx] = useState(-1);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);

  const fillRahulConflictTemplate = () => {
    setForm({
      applicant_name: "Rahul Sharma",
      application_code: "",
      requested_amount: "500000",
      monthly_income: "50000",
      employment_type: "SALARIED",
      employment_duration_months: "28",
      credit_score: "780",
      existing_debt: "100000",
      previous_repayment_status: "SUCCESSFUL",
    });
  };

  const handleCreateApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (form.applicant_name.trim().length < 2) {
      setFormError("Applicant name must be at least 2 characters.");
      return;
    }
    const credit = Number(form.credit_score);
    if (Number.isNaN(credit) || credit < 300 || credit > 900) {
      setFormError("Credit score must be between 300 and 900.");
      return;
    }
    const reqAmt = Number(form.requested_amount);
    if (Number.isNaN(reqAmt) || reqAmt <= 0) {
      setFormError("Requested loan amount must be greater than 0.");
      return;
    }

    setCreatingApp(true);
    try {
      const created = await applicationsApi.create({
        applicant_name: form.applicant_name.trim(),
        application_code: form.application_code.trim() || undefined,
        requested_amount: reqAmt,
        monthly_income: Number(form.monthly_income) || 0,
        employment_type: form.employment_type,
        employment_duration_months: Number(form.employment_duration_months) || 0,
        credit_score: credit,
        existing_debt: Number(form.existing_debt) || 0,
        previous_repayment_status: form.previous_repayment_status,
      });
      setApplication(created);
      const evs = await evidenceApi.listForApplication(created.id);
      setEvidenceList(evs);
      setStep(2);
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setCreatingApp(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !application) return;
    setUploadError(null);
    setUploading(true);
    try {
      const uploaded = await evidenceApi.upload(
        application.id,
        uploadCategory,
        uploadSourceName.trim() || file.name,
        file
      );
      setEvidenceList((prev) => [...prev, uploaded]);
      setUploadSourceName("");
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleRunDecisionEngine = async () => {
    if (!application) return;
    setAnalyzeError(null);
    setAnalyzing(true);
    setActiveStageIdx(0);

    // Advance stage indicator smoothly while real backend API runs
    const timer = setInterval(() => {
      setActiveStageIdx((prev) => (prev < PIPELINE_STAGES.length - 2 ? prev + 1 : prev));
    }, 220);

    try {
      const res = await decisionsApi.analyze(application.id);
      clearInterval(timer);
      setActiveStageIdx(PIPELINE_STAGES.length - 1);
      setDecision(res);
      setStep(3);
      queryClient.invalidateQueries();
    } catch (err) {
      clearInterval(timer);
      setAnalyzeError((err as Error).message);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            New Loan Decision Workflow
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Capture applicant claims, upload multi-format evidence, detect conflicts, and generate an audited decision.
          </p>
        </div>
        {step === 1 && (
          <button
            type="button"
            onClick={fillRahulConflictTemplate}
            className="px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 text-xs font-medium hover:bg-cyan-500/20"
          >
            Prefill Rahul Sharma Demo Profile
          </button>
        )}
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { num: 1, title: "1. Applicant Information" },
          { num: 2, title: "2. Evidence Upload & Analysis" },
          { num: 3, title: "3. Audited Decision Result" },
        ].map((s) => (
          <div
            key={s.num}
            className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              step === s.num
                ? "border-cyan-500 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300"
                : step > s.num
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 text-slate-500"
            }`}
          >
            <span>{s.title}</span>
          </div>
        ))}
      </div>

      {/* STEP 1 */}
      {step === 1 && (
        <form
          onSubmit={handleCreateApplication}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-6 space-y-5"
        >
          {formError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Applicant Name *
              </label>
              <input
                required
                value={form.applicant_name}
                onChange={(e) => setForm({ ...form, applicant_name: e.target.value })}
                placeholder="e.g., Rahul Sharma"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Application ID (Optional)
              </label>
              <input
                value={form.application_code}
                onChange={(e) => setForm({ ...form, application_code: e.target.value })}
                placeholder="Auto-generated if blank"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Requested Loan Amount (₹) *
              </label>
              <input
                type="number"
                min={1}
                required
                value={form.requested_amount}
                onChange={(e) => setForm({ ...form, requested_amount: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Stated Monthly Income (₹) *
              </label>
              <input
                type="number"
                min={0}
                required
                value={form.monthly_income}
                onChange={(e) => setForm({ ...form, monthly_income: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Employment Type
              </label>
              <select
                value={form.employment_type}
                onChange={(e) => setForm({ ...form, employment_type: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
              >
                <option value="SALARIED">Salaried</option>
                <option value="SELF_EMPLOYED">Self-Employed</option>
                <option value="BUSINESS">Business Owner</option>
                <option value="FREELANCE">Freelance</option>
                <option value="UNEMPLOYED">Unemployed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Employment Duration (Months)
              </label>
              <input
                type="number"
                min={0}
                required
                value={form.employment_duration_months}
                onChange={(e) => setForm({ ...form, employment_duration_months: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Credit Score (300–900) *
              </label>
              <input
                type="number"
                min={300}
                max={900}
                required
                value={form.credit_score}
                onChange={(e) => setForm({ ...form, credit_score: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Existing Debt (₹)
              </label>
              <input
                type="number"
                min={0}
                value={form.existing_debt}
                onChange={(e) => setForm({ ...form, existing_debt: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Previous Repayment Status
              </label>
              <select
                value={form.previous_repayment_status}
                onChange={(e) => setForm({ ...form, previous_repayment_status: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
              >
                <option value="SUCCESSFUL">Successful</option>
                <option value="NONE">None / First Time</option>
                <option value="LATE">Late Payments</option>
                <option value="DEFAULTED">Defaulted</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={creatingApp}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 text-white text-sm font-semibold hover:from-blue-500 hover:to-cyan-500 disabled:opacity-60"
            >
              {creatingApp ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
              Save Application & Continue to Evidence
            </button>
          </div>
        </form>
      )}

      {/* STEP 2 */}
      {step === 2 && application && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-mono text-cyan-500">{application.application_code}</div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {application.applicant_name} — {formatINR(application.requested_amount)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Stated Income: {formatINR(application.monthly_income)} • Credit Score: {application.credit_score} • Existing Debt:{" "}
                {formatINR(application.existing_debt)}
              </p>
            </div>
            <button
              onClick={handleRunDecisionEngine}
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 text-white text-sm font-semibold hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-60"
            >
              {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Analyze & Generate Decision
            </button>
          </div>

          {analyzing && (
            <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/5 p-5">
              <div className="text-xs font-semibold text-cyan-500 uppercase tracking-wider mb-3">
                Executing Self-Auditing Decision Pipeline...
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {PIPELINE_STAGES.map((stage, i) => (
                  <div
                    key={stage}
                    className={`px-3 py-2 rounded-lg text-xs flex items-center gap-2 border ${
                      i < activeStageIdx
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                        : i === activeStageIdx
                        ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
                        : "border-slate-800 text-slate-500"
                    }`}
                  >
                    {i < activeStageIdx ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : i === activeStageIdx ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <span className="w-3.5 h-3.5 rounded-full border border-slate-600 shrink-0" />
                    )}
                    <span>{stage}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {analyzeError && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-400">
              Pipeline Error: {analyzeError}
            </div>
          )}

          {/* Upload Form */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-cyan-500" /> Upload Supporting Documents (PDF, CSV, XLSX, JSON, TXT)
            </h3>
            {uploadError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">
                {uploadError}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Evidence Category</label>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
                >
                  <option value="FINANCIAL">Financial (Salary Slip / Bank Statement)</option>
                  <option value="CREDIT">Credit (Bureau Report)</option>
                  <option value="IDENTITY">Identity (KYC / ID)</option>
                  <option value="EMPLOYMENT">Employment (HR Letter)</option>
                  <option value="REPAYMENT">Repayment Ledger</option>
                  <option value="SUPPORTING">Supporting Document</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Source Label</label>
                <input
                  value={uploadSourceName}
                  onChange={(e) => setUploadSourceName(e.target.value)}
                  placeholder="e.g., Salary Slip PDF or Bank Statement"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Select File</label>
                <label className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-dashed border-cyan-500/50 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 text-sm font-medium cursor-pointer hover:bg-cyan-500/20">
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploading ? "Parsing & Hashing..." : "Choose File to Upload"}
                  <input
                    type="file"
                    accept=".pdf,.csv,.xlsx,.txt,.json"
                    onChange={handleFileUpload}
                    disabled={uploading}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Uploaded Evidence Table */}
            <div className="pt-2 space-y-2.5">
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Recorded Evidence & Provenance ({evidenceList.length})
              </div>
              {evidenceList.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-850/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText className="w-4 h-4 text-cyan-500" />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {ev.source_name}
                      </span>
                      <StatusBadge value={ev.category} />
                      <StatusBadge value={ev.verification_status} />
                      <StatusBadge value={ev.fact_type} />
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      Extracted: {ev.normalized_value_summary || "—"}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {ev.file_name ? `${ev.file_name} (${formatBytes(ev.file_size)}) • ` : ""}
                      {ev.file_hash_sha256 ? `SHA-256: ${truncateHash(ev.file_hash_sha256, 12)}` : "Self-reported baseline"}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-semibold text-cyan-500">
                      Reliability {(ev.reliability_score * 100).toFixed(0)}%
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Extraction {(ev.extraction_confidence * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* STEP 3 */}
      {step === 3 && decision && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <StatusBadge value={decision.result} size="md" />
                <span className="text-sm font-mono text-slate-500">{decision.application_code}</span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {decision.applicant_name} — {decision.confidence_score.toFixed(1)}% Confidence
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
                {decision.explanation}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => navigate(`/graph/${decision.id}`)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500"
              >
                <GitBranch className="w-4 h-4" /> Open Evidence Graph
              </button>
              <button
                onClick={() => navigate(`/decisions/${decision.id}`)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500"
              >
                <FileCheck2 className="w-4 h-4" /> Full Audit & Details
              </button>
            </div>
          </div>

          <ConfidenceBreakdownCard
            score={decision.confidence_score}
            level={decision.confidence_level}
            calibrationStatus={decision.calibration_status}
            breakdown={decision.confidence_breakdown_json}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
                <ShieldAlert className="w-4 h-4 text-rose-500" />
                Risk Indicators & Conflicts ({decision.risk_indicators_json.length})
              </h3>
              {decision.risk_indicators_json.length === 0 ? (
                <p className="text-xs text-slate-500">No risk indicators or conflicts detected.</p>
              ) : (
                <div className="space-y-2.5">
                  {decision.risk_indicators_json.map((r, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-rose-400">{r.indicator}</span>
                        <StatusBadge value={r.severity} />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{r.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Missing Info & Policy Evaluations
              </h3>
              <div className="space-y-2">
                {decision.missing_information_json.map((m, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs"
                  >
                    <span className="font-semibold text-amber-500">Missing {m.field_or_category}:</span>{" "}
                    {m.description}
                  </div>
                ))}
                {decision.policy_evaluations_json.map((p) => (
                  <div
                    key={p.policy_code}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-navy-850 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono text-cyan-500 mr-1.5">{p.policy_code}</span>
                      <span className="font-medium">{p.name}</span>
                      <div className="text-[11px] text-slate-500 mt-0.5">{p.explanation}</div>
                    </div>
                    <StatusBadge value={p.result} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
