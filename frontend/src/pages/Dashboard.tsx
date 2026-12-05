import React from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  ShieldAlert,
  Sparkles,
  Target,
  XCircle,
  ArrowRight,
  Lock,
} from "lucide-react";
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
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { analyticsApi, demoApi } from "../services/feedback";
import { EmptyState, ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";
import { formatDateTime, formatINR, truncateHash } from "../utils/formatters";

const OUTCOME_COLORS: Record<string, string> = {
  SUCCESS: "#10B981",
  FAILURE: "#F43F5E",
  PARTIAL_SUCCESS: "#F59E0B",
  PENDING: "#6366F1",
  UNKNOWN: "#64748B",
};

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["overview-analytics"],
    queryFn: analyticsApi.overview,
  });

  const loadDemoMut = useMutation({
    mutationFn: () => demoApi.load(true),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  if (isLoading) return <LoadingState label="Aggregating decision intelligence metrics..." />;
  if (isError) return <ErrorState message={(error as Error).message} onRetry={() => refetch()} />;
  if (!data) return null;

  const { kpis } = data;

  if (kpis.total_decisions === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Decision Intelligence Overview
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Live database metrics across loan decisions, evidence conflicts, confidence calibration, and outcomes.
          </p>
        </div>
        <EmptyState
          title="No Decisions Recorded Yet"
          description="Your workspace database is clean. Load the 11-scenario demonstration dataset to explore conflicts, evidence graphs, hash-chained audits, and error attribution — or create a new loan decision."
          action={
            <>
              <button
                onClick={() => loadDemoMut.mutate()}
                disabled={loadDemoMut.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 text-white text-sm font-medium hover:from-blue-500 hover:to-cyan-500"
              >
                <Sparkles className="w-4 h-4" />
                {loadDemoMut.isPending ? "Loading Demo Scenarios..." : "Load Demonstration Data"}
              </button>
              <button
                onClick={() => navigate("/new-decision")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-navy-850"
              >
                Create Loan Application
              </button>
            </>
          }
        />
      </div>
    );
  }

  const statCards = [
    {
      label: "Total Decisions",
      value: kpis.total_decisions,
      icon: Activity,
      color: "text-blue-500",
      onClick: () => navigate("/decisions"),
    },
    {
      label: "Approved",
      value: kpis.approved_decisions,
      icon: CheckCircle2,
      color: "text-emerald-500",
      onClick: () => navigate("/decisions?result=APPROVE"),
    },
    {
      label: "Rejected",
      value: kpis.rejected_decisions,
      icon: XCircle,
      color: "text-rose-500",
      onClick: () => navigate("/decisions?result=REJECT"),
    },
    {
      label: "Needs Review",
      value: kpis.needs_review_decisions,
      icon: Clock,
      color: "text-amber-500",
      onClick: () => navigate("/decisions?result=NEEDS_REVIEW"),
    },
    {
      label: "Evidence Conflicts",
      value: kpis.evidence_conflicts_detected,
      icon: ShieldAlert,
      color: "text-rose-500",
      onClick: () => navigate("/decisions?has_conflicts=true"),
    },
    {
      label: "Missing Info Alerts",
      value: kpis.missing_information_alerts,
      icon: FileWarning,
      color: "text-amber-500",
      onClick: () => navigate("/decisions?has_missing_info=true"),
    },
    {
      label: "Avg Confidence",
      value: `${kpis.average_confidence.toFixed(1)}%`,
      icon: Target,
      color: "text-cyan-500",
      onClick: () => navigate("/analytics"),
    },
    {
      label: "Prediction Accuracy",
      value: kpis.prediction_accuracy !== null ? `${kpis.prediction_accuracy.toFixed(1)}%` : "Insufficient",
      sub: `${kpis.matured_outcomes_count} matured • ${kpis.pending_outcome_feedback} pending`,
      icon: AlertTriangle,
      color: "text-violet-500",
      onClick: () => navigate("/feedback"),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Decision Intelligence Overview
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time telemetry from stored evidence, conflicts, policies, and matured outcome records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">Calibration:</span>
          <StatusBadge value={data.calibration_status} size="md" />
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((c) => (
          <button
            key={c.label}
            onClick={c.onClick}
            className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-4 hover:border-cyan-500/40 transition group"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{c.label}</span>
              <c.icon className={`w-4 h-4 ${c.color}`} />
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">{c.value}</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 transition" />
            </div>
            {c.sub && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{c.sub}</div>
            )}
          </button>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Confidence Distribution
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Decisions grouped by effective confidence band
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.confidence_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" opacity={0.35} />
                <XAxis dataKey="range" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B132B",
                    borderColor: "#1E293B",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" fill="#06B6D4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Decision Trends
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Daily approvals, rejections, and manual reviews
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.decision_trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" opacity={0.35} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B132B",
                    borderColor: "#1E293B",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                />
                <Line type="monotone" dataKey="APPROVE" stroke="#10B981" strokeWidth={2} />
                <Line type="monotone" dataKey="NEEDS_REVIEW" stroke="#F59E0B" strokeWidth={2} />
                <Line type="monotone" dataKey="REJECT" stroke="#F43F5E" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Observed Outcome Mix
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Post-decision repayment & outcome feedback
          </p>
          {data.outcome_breakdown.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500">
              No outcomes submitted yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.outcome_breakdown}
                    dataKey="count"
                    nameKey="outcome"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {data.outcome_breakdown.map((entry) => (
                      <Cell
                        key={entry.outcome}
                        fill={OUTCOME_COLORS[entry.outcome] || "#3B82F6"}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0B132B",
                      borderColor: "#1E293B",
                      borderRadius: "10px",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Decisions & Audit Chain */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Decisions</h3>
            <button
              onClick={() => navigate("/decisions")}
              className="text-xs font-medium text-cyan-500 hover:underline"
            >
              View all →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Applicant</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Decision</th>
                  <th className="py-2 pr-3">Confidence</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {data.recent_decisions.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-navy-850/60">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {d.applicant_name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">{d.application_code}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{formatINR(d.requested_amount)}</td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge value={d.result} />
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{d.confidence_score.toFixed(1)}%</td>
                    <td className="py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => navigate(`/decisions/${d.id}`)}
                          className="text-cyan-500 hover:underline font-medium"
                        >
                          Inspect
                        </button>
                        <button
                          onClick={() => navigate(`/graph/${d.id}`)}
                          className="text-violet-400 hover:underline font-medium"
                        >
                          Graph
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-emerald-500" />
              Recent Audit Chain Events
            </h3>
            <button
              onClick={() => navigate("/audit")}
              className="text-xs font-medium text-cyan-500 hover:underline"
            >
              Audit Trails →
            </button>
          </div>
          <div className="space-y-2.5">
            {data.recent_audit_events.map((ev) => (
              <div
                key={ev.audit_id}
                onClick={() => navigate(`/decisions/${ev.decision_id}`)}
                className="p-3 rounded-xl bg-slate-50 dark:bg-navy-850 border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-cyan-500/40 transition"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-semibold text-cyan-500">
                    #{ev.sequence_number} • {ev.event_type}
                  </span>
                  <span className="text-[10px] text-slate-500">{formatDateTime(ev.created_at)}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                  SHA-256: {truncateHash(ev.record_hash, 14)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
