import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertOctagon, ArrowUpRight } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { feedbackApi } from "../services/feedback";
import { EmptyState, ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";
import { formatDateTime } from "../utils/formatters";

export const ErrorAttribution: React.FC = () => {
  const navigate = useNavigate();
  const [categoryFilter, setCategoryFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["error-attributions", categoryFilter, severityFilter],
    queryFn: () =>
      feedbackApi.listErrors({
        error_category: categoryFilter || undefined,
        severity: severityFilter || undefined,
      }),
  });

  if (isLoading) return <LoadingState label="Analyzing error attribution records..." />;
  if (isError) return <ErrorState message={(error as Error).message} onRetry={() => refetch()} />;

  const list = data || [];
  const catCounts = Object.entries(
    list.reduce<Record<string, number>>((acc, item) => {
      acc[item.error_category] = (acc[item.error_category] || 0) + 1;
      return acc;
    }, {})
  ).map(([category, count]) => ({ category: category.replace(/_/g, " "), count }));

  const overestimationCount = list.filter(
    (e) => e.error_category === "CONFIDENCE_OVERESTIMATION"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <AlertOctagon className="w-6 h-6 text-rose-500" />
            Error Attribution Engine
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Root-cause analysis when observed outcomes diverge from AI predictions — distinguishing confirmed causes from hypotheses.
          </p>
        </div>

        <div className="flex gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs"
          >
            <option value="">All Categories</option>
            <option value="INCORRECT_SOURCE_INFO">Incorrect Source Info</option>
            <option value="MISSING_EVIDENCE">Missing Evidence</option>
            <option value="INCORRECT_EXTRACTION">Incorrect Extraction</option>
            <option value="CONFLICT_DETECTION_FAILURE">Conflict Detection Failure</option>
            <option value="INCORRECT_RELIABILITY_ASSESSMENT">Incorrect Reliability</option>
            <option value="CONFIDENCE_OVERESTIMATION">Confidence Overestimation</option>
            <option value="UNEXPECTED_EXTERNAL_EVENT">Unexpected External Event</option>
            <option value="UNKNOWN_CAUSE">Unknown Cause</option>
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs"
          >
            <option value="">All Severities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState
          title="No Prediction Errors Attributed"
          description="Error attributions appear automatically when an observed outcome contradicts a decision (e.g., an approved loan defaults). Submit an outcome in Outcome Feedback or load the demo dataset."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-4">
              <div className="text-xs text-slate-500">Total Prediction Errors</div>
              <div className="text-2xl font-bold mt-1">{list.length}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-4">
              <div className="text-xs text-slate-500">Top Failure Category</div>
              <div className="text-sm font-bold text-rose-400 mt-2">
                {catCounts[0]?.category || "—"}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-4">
              <div className="text-xs text-slate-500">Confidence Overestimation Cases</div>
              <div className="text-2xl font-bold mt-1 text-amber-400">{overestimationCount}</div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
            <h3 className="text-sm font-semibold mb-3">Error Category Distribution</h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={catCounts}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" opacity={0.35} />
                  <XAxis dataKey="category" tick={{ fontSize: 10, fill: "#94a3b8" }} />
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

          <div className="space-y-3">
            {list.map((err) => (
              <div
                key={err.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {err.applicant_name}{" "}
                      <span className="font-mono text-xs text-slate-500">({err.application_code})</span>
                    </span>
                    <div className="text-[11px] text-slate-500">
                      Expected: <strong>{err.expected_result}</strong> • Actual: <strong>{err.actual_result}</strong> •{" "}
                      {formatDateTime(err.created_at)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge value={err.error_category} />
                    <StatusBadge value={err.attribution_certainty} />
                    <StatusBadge value={err.severity} />
                    <button
                      onClick={() => navigate(`/decisions/${err.decision_id}`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/10 text-cyan-500 text-xs font-medium hover:bg-cyan-500/20"
                    >
                      Inspect <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs font-semibold text-rose-400">{err.likely_root_cause}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">{err.explanation}</p>
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300">
                  <strong>Corrective Action:</strong> {err.recommended_corrective_action}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
