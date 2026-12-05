import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { analyticsApi } from "../services/feedback";
import { EmptyState, ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";

export const Analytics: React.FC = () => {
  const [decisionType, setDecisionType] = useState("");
  const [outcome, setOutcome] = useState("");
  const [conflictSeverity, setConflictSeverity] = useState("");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["analytics-performance", decisionType, outcome, conflictSeverity],
    queryFn: () =>
      analyticsApi.performance({
        decision_type: decisionType || undefined,
        outcome: outcome || undefined,
        conflict_severity: conflictSeverity || undefined,
      }),
  });

  if (isLoading) return <LoadingState label="Computing statistical performance & calibration..." />;
  if (isError) return <ErrorState message={(error as Error).message} onRetry={() => refetch()} />;

  const perf = (data || {}) as {
    filtered_count: number;
    decision_distribution: Array<{ name: string; value: number }>;
    confidence_distribution: Array<{ range: string; count: number }>;
    evidence_reliability_distribution: Array<{ band: string; count: number }>;
    conflict_severity_distribution: Array<{ severity: string; count: number }>;
    missing_information_trends: Array<{ category: string; count: number }>;
    calibration_summary: {
      latest_version: string | null;
      status: string;
      sample_count: number;
      brier_score: number | null;
      expected_calibration_error: number | null;
      accuracy: number | null;
      reliability_bins: Array<{
        bin: string;
        count: number;
        avg_predicted_confidence: number | null;
        observed_accuracy: number | null;
      }>;
      notes: string;
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-cyan-500" />
            Performance & Calibration Analytics
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Empirical Brier score, Expected Calibration Error (ECE), reliability diagram, and evidence quality metrics.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={decisionType}
            onChange={(e) => setDecisionType(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs"
          >
            <option value="">All Decisions</option>
            <option value="APPROVE">APPROVE</option>
            <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
            <option value="REJECT">REJECT</option>
          </select>
          <select
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs"
          >
            <option value="">All Outcomes</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="FAILURE">FAILURE</option>
          </select>
          <select
            value={conflictSeverity}
            onChange={(e) => setConflictSeverity(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs"
          >
            <option value="">All Conflict Severities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
        </div>
      </div>

      {perf.filtered_count === 0 ? (
        <EmptyState
          title="Insufficient Records for Current Filter"
          description="Adjust filters or load the demonstration dataset to inspect calibration and decision analytics."
        />
      ) : (
        <>
          {/* Calibration Summary */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-semibold">Calibration & Statistical Validation</h3>
                <p className="text-xs text-slate-500 mt-0.5">{perf.calibration_summary?.notes}</p>
              </div>
              <StatusBadge value={perf.calibration_summary?.status || "INSUFFICIENT_DATA"} size="md" />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-850">
                <div className="text-[11px] text-slate-500">Eligible Outcomes</div>
                <div className="text-lg font-bold font-mono">{perf.calibration_summary?.sample_count ?? 0}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-850">
                <div className="text-[11px] text-slate-500">Brier Score</div>
                <div className="text-lg font-bold font-mono">
                  {perf.calibration_summary?.brier_score !== null && perf.calibration_summary?.brier_score !== undefined
                    ? perf.calibration_summary.brier_score.toFixed(4)
                    : "N/A"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-850">
                <div className="text-[11px] text-slate-500">Calibration Error (ECE)</div>
                <div className="text-lg font-bold font-mono">
                  {perf.calibration_summary?.expected_calibration_error !== null &&
                  perf.calibration_summary?.expected_calibration_error !== undefined
                    ? perf.calibration_summary.expected_calibration_error.toFixed(4)
                    : "N/A"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-850">
                <div className="text-[11px] text-slate-500">Observed Accuracy</div>
                <div className="text-lg font-bold font-mono">
                  {perf.calibration_summary?.accuracy !== null && perf.calibration_summary?.accuracy !== undefined
                    ? `${(perf.calibration_summary.accuracy * 100).toFixed(1)}%`
                    : "N/A"}
                </div>
              </div>
            </div>

            {perf.calibration_summary?.reliability_bins &&
              perf.calibration_summary.reliability_bins.some((b) => b.count > 0) && (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={perf.calibration_summary.reliability_bins.filter((b) => b.count > 0)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" opacity={0.35} />
                      <XAxis dataKey="bin" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0B132B",
                          borderColor: "#1E293B",
                          borderRadius: "10px",
                          fontSize: "12px",
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="avg_predicted_confidence"
                        name="Predicted Confidence %"
                        stroke="#06B6D4"
                        strokeWidth={2}
                      />
                      <Line
                        type="monotone"
                        dataKey="observed_accuracy"
                        name="Observed Accuracy %"
                        stroke="#10B981"
                        strokeWidth={2}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
              <h3 className="text-sm font-semibold mb-3">Conflict Severity Distribution</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perf.conflict_severity_distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" opacity={0.35} />
                    <XAxis dataKey="severity" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#94a3b8" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0B132B",
                        borderColor: "#1E293B",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="count" fill="#F43F5E" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
              <h3 className="text-sm font-semibold mb-3">Evidence Reliability Distribution</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perf.evidence_reliability_distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" opacity={0.35} />
                    <XAxis dataKey="band" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#94a3b8" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0B132B",
                        borderColor: "#1E293B",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="count" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
