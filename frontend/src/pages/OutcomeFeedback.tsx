import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MessageSquarePlus, RefreshCw } from "lucide-react";
import { decisionsApi } from "../services/decisions";
import { feedbackApi } from "../services/feedback";
import { EmptyState, ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";
import { formatDateTime, formatINR } from "../utils/formatters";

export const OutcomeFeedback: React.FC = () => {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const decisionsQuery = useQuery({
    queryKey: ["decisions-feedback"],
    queryFn: () => decisionsApi.list(),
  });
  const feedbackQuery = useQuery({
    queryKey: ["feedback-list"],
    queryFn: () => feedbackApi.list(),
  });
  const calQuery = useQuery({
    queryKey: ["calibration-versions"],
    queryFn: () => feedbackApi.listCalibration(),
  });

  const [decisionId, setDecisionId] = useState(searchParams.get("decision_id") || "");
  const [actualOutcome, setActualOutcome] = useState("SUCCESS");
  const [repaymentStatus, setRepaymentStatus] = useState("PAID_ON_TIME");
  const [observationDays, setObservationDays] = useState("180");
  const [financialLoss, setFinancialLoss] = useState("0");
  const [notes, setNotes] = useState("");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [lastResultMsg, setLastResultMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!decisionId && decisionsQuery.data && decisionsQuery.data.length > 0) {
      setDecisionId(decisionsQuery.data[0].id);
    }
  }, [decisionId, decisionsQuery.data]);

  const submitMut = useMutation({
    mutationFn: () =>
      feedbackApi.submit({
        decision_id: decisionId,
        actual_outcome: actualOutcome,
        observation_period_days: Number(observationDays) || 180,
        repayment_status: repaymentStatus,
        financial_loss: Number(financialLoss) || 0,
        feedback_notes: notes,
        supporting_evidence_ref: evidenceRef || undefined,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries();
      setNotes("");
      setLastResultMsg(
        `Outcome recorded (${res.outcome.actual_outcome}). Calibration version ${res.calibration.version_tag}: ${res.calibration.notes}`
      );
    },
  });

  const latestCal = calQuery.data?.[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <MessageSquarePlus className="w-6 h-6 text-cyan-500" />
          Outcome Feedback & Controlled Learning
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Submit real post-decision loan outcomes to evaluate prediction accuracy, trigger error attribution, and update versioned calibration models.
        </p>
      </div>

      {/* Calibration Status Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-cyan-500" />
            <span className="text-sm font-semibold">Confidence Calibration Status</span>
            <StatusBadge value={latestCal?.status || "INSUFFICIENT_DATA"} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {latestCal?.notes || "Calibration data insufficient. Submit eligible labeled outcomes to activate isotonic calibration."}
          </p>
        </div>
        {latestCal && latestCal.status === "ACTIVE" && (
          <div className="flex gap-5 text-xs">
            <div>
              <div className="text-slate-500">Version</div>
              <div className="font-mono font-bold text-cyan-500">{latestCal.version_tag}</div>
            </div>
            <div>
              <div className="text-slate-500">Labeled Samples</div>
              <div className="font-mono font-bold">{latestCal.sample_count}</div>
            </div>
            <div>
              <div className="text-slate-500">Brier Score</div>
              <div className="font-mono font-bold">{latestCal.brier_score?.toFixed(4) ?? "—"}</div>
            </div>
            <div>
              <div className="text-slate-500">ECE</div>
              <div className="font-mono font-bold">
                {latestCal.expected_calibration_error?.toFixed(4) ?? "—"}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Submit Outcome Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMut.mutate();
          }}
          className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Record Actual Post-Decision Outcome
          </h3>

          {lastResultMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lastResultMsg}</span>
            </div>
          )}

          {submitMut.isError && (
            <ErrorState message={(submitMut.error as Error).message} />
          )}

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Decision</label>
            <select
              required
              value={decisionId}
              onChange={(e) => setDecisionId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-xs"
            >
              {(decisionsQuery.data || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.applicant_name} ({d.application_code}) — {d.result} ({d.confidence_score.toFixed(0)}%)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Actual Outcome</label>
              <select
                value={actualOutcome}
                onChange={(e) => setActualOutcome(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-xs"
              >
                <option value="SUCCESS">SUCCESS</option>
                <option value="FAILURE">FAILURE</option>
                <option value="PARTIAL_SUCCESS">PARTIAL_SUCCESS</option>
                <option value="PENDING">PENDING</option>
                <option value="UNKNOWN">UNKNOWN</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Repayment Status</label>
              <select
                value={repaymentStatus}
                onChange={(e) => setRepaymentStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-xs"
              >
                <option value="PAID_ON_TIME">PAID_ON_TIME</option>
                <option value="PARTIAL">PARTIAL</option>
                <option value="DELINQUENT">DELINQUENT</option>
                <option value="DEFAULTED">DEFAULTED</option>
                <option value="NOT_APPLICABLE">NOT_APPLICABLE</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Observation (Days)</label>
              <input
                type="number"
                min={1}
                value={observationDays}
                onChange={(e) => setObservationDays(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Financial Loss (₹)</label>
              <input
                type="number"
                min={0}
                value={financialLoss}
                onChange={(e) => setFinancialLoss(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Outcome Evidence Reference</label>
            <input
              value={evidenceRef}
              onChange={(e) => setEvidenceRef(e.target.value)}
              placeholder="e.g., bureau-ledger-6m-report.json"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Feedback Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Describe repayment outcome or root cause (e.g., unexpected layoff, fabricated income document)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={submitMut.isPending || !decisionId}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 text-white text-xs font-semibold hover:from-blue-500 hover:to-cyan-500 disabled:opacity-60"
          >
            {submitMut.isPending ? "Recording & Recalibrating..." : "Submit Outcome & Update Calibration"}
          </button>
        </form>

        {/* Feedback History */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Prediction vs Actual Outcome Ledger
          </h3>
          {feedbackQuery.isLoading ? (
            <LoadingState />
          ) : !feedbackQuery.data || feedbackQuery.data.length === 0 ? (
            <EmptyState
              title="No Outcomes Recorded Yet"
              description="Submit an outcome on the left or load the demo dataset to see prediction comparisons and calibration history."
            />
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
              {feedbackQuery.data.map((o) => (
                <div
                  key={o.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-850/60 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold">
                      {o.applicant_name}{" "}
                      <span className="font-mono text-slate-500">({o.application_code})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge value={o.predicted_result || "N/A"} />
                      <span className="text-[11px] text-slate-400">→</span>
                      <StatusBadge value={o.actual_outcome} />
                      {o.prediction_correct === true && <StatusBadge value="PASS" />}
                      {o.prediction_correct === false && <StatusBadge value="FAIL" />}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-3">
                    <span>Confidence: {o.predicted_confidence?.toFixed(1)}%</span>
                    <span>Repayment: {o.repayment_status}</span>
                    <span>Loss: {formatINR(o.financial_loss)}</span>
                    <span>{formatDateTime(o.outcome_date)}</span>
                  </div>
                  {o.feedback_notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">{o.feedback_notes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
