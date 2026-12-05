import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, GitBranch, Eye } from "lucide-react";
import { decisionsApi } from "../services/decisions";
import { EmptyState, ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";
import { formatDateTime, formatINR } from "../utils/formatters";

export const DecisionHistory: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get("search") || "");
  const resultFilter = searchParams.get("result") || "";
  const hasConflicts = searchParams.get("has_conflicts") === "true" ? true : undefined;
  const hasMissing = searchParams.get("has_missing_info") === "true" ? true : undefined;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["decisions", resultFilter, hasConflicts, hasMissing, search],
    queryFn: () =>
      decisionsApi.list({
        result: resultFilter || undefined,
        has_conflicts: hasConflicts,
        has_missing_info: hasMissing,
        search: search || undefined,
      }),
  });

  const setResultParam = (val: string) => {
    const next = new URLSearchParams(searchParams);
    if (val) next.set("result", val);
    else next.delete("result");
    setSearchParams(next);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Decision History</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Immutable decision records with evidence counts, conflict flags, and outcome status.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search applicant name, code, or decision ID..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
          />
        </div>
        <select
          value={resultFilter}
          onChange={(e) => setResultParam(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
        >
          <option value="">All Outcomes</option>
          <option value="APPROVE">APPROVE</option>
          <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
          <option value="REJECT">REJECT</option>
        </select>
        {(hasConflicts || hasMissing || resultFilter) && (
          <button
            onClick={() => setSearchParams(new URLSearchParams())}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-cyan-500"
          >
            Reset Filters
          </button>
        )}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : !data || data.length === 0 ? (
        <EmptyState
          title="No Matching Decisions"
          description="Try clearing filters, creating a new loan application, or loading the demonstration dataset."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-850 text-slate-500">
                  <th className="py-3 px-4">Applicant</th>
                  <th className="py-3 px-4">Loan Amount</th>
                  <th className="py-3 px-4">Decision</th>
                  <th className="py-3 px-4">Confidence</th>
                  <th className="py-3 px-4">Conflicts / Missing</th>
                  <th className="py-3 px-4">Actual Outcome</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {data.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-navy-850/50">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {d.applicant_name || "Applicant"}
                        </span>
                        {d.is_demo && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-violet-500/15 text-violet-400 border border-violet-500/30">
                            DEMO DATA
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">{d.application_code}</div>
                    </td>
                    <td className="py-3 px-4 font-mono">{formatINR(d.requested_amount)}</td>
                    <td className="py-3 px-4">
                      <StatusBadge value={d.result} />
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-mono font-semibold">{d.confidence_score.toFixed(1)}%</span>
                      <span className="ml-1.5 text-[10px] text-slate-500">({d.confidence_level})</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={d.conflicts_count > 0 ? "text-rose-400 font-semibold" : "text-slate-500"}>
                        {d.conflicts_count} conflicts
                      </span>
                      <span className="text-slate-500"> • {d.missing_information_json.length} missing</span>
                    </td>
                    <td className="py-3 px-4">
                      {d.latest_outcome ? <StatusBadge value={d.latest_outcome} /> : <span className="text-slate-500">Pending</span>}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{formatDateTime(d.created_at)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => navigate(`/decisions/${d.id}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/10 text-cyan-500 hover:bg-cyan-500/20 font-medium"
                        >
                          <Eye className="w-3.5 h-3.5" /> Details
                        </button>
                        <button
                          onClick={() => navigate(`/graph/${d.id}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 font-medium"
                        >
                          <GitBranch className="w-3.5 h-3.5" /> Graph
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
