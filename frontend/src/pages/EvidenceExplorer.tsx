import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileSearch, ShieldAlert } from "lucide-react";
import { evidenceApi } from "../services/evidence";
import { EmptyState, ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";
import { formatBytes, formatDateTime, truncateHash } from "../utils/formatters";
import type { VerificationStatus } from "../types";

export const EvidenceExplorer: React.FC = () => {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState("");
  const [verifStatus, setVerifStatus] = useState("");
  const [includeClaims, setIncludeClaims] = useState(false);

  const evidenceQuery = useQuery({
    queryKey: ["evidence-all", category, verifStatus, includeClaims],
    queryFn: () =>
      evidenceApi.listAll({
        category: category || undefined,
        verification_status: verifStatus || undefined,
        include_form_claims: includeClaims,
      }),
  });

  const conflictsQuery = useQuery({
    queryKey: ["conflicts-all"],
    queryFn: () => evidenceApi.listConflicts(),
  });

  const verifyMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: VerificationStatus }) =>
      evidenceApi.verify(id, status, "Verified via Evidence Explorer"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["evidence-all"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Evidence Explorer</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Inspect ingested documents, SHA-256 provenance hashes, extracted facts, reliability scores, and conflicts.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-4 flex flex-wrap items-center gap-3">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
        >
          <option value="">All Categories</option>
          <option value="FINANCIAL">FINANCIAL</option>
          <option value="CREDIT">CREDIT</option>
          <option value="IDENTITY">IDENTITY</option>
          <option value="EMPLOYMENT">EMPLOYMENT</option>
          <option value="REPAYMENT">REPAYMENT</option>
          <option value="SUPPORTING">SUPPORTING</option>
        </select>

        <select
          value={verifStatus}
          onChange={(e) => setVerifStatus(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm"
        >
          <option value="">All Verification States</option>
          <option value="UPLOADED">UPLOADED</option>
          <option value="PARSED">PARSED</option>
          <option value="VALIDATED">VALIDATED</option>
          <option value="INDEPENDENTLY_VERIFIED">INDEPENDENTLY_VERIFIED</option>
        </select>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 ml-auto cursor-pointer">
          <input
            type="checkbox"
            checked={includeClaims}
            onChange={(e) => setIncludeClaims(e.target.checked)}
            className="rounded border-slate-600"
          />
          Include Self-Reported Form Claims
        </label>
      </div>

      {evidenceQuery.isLoading ? (
        <LoadingState />
      ) : evidenceQuery.isError ? (
        <ErrorState message={(evidenceQuery.error as Error).message} />
      ) : !evidenceQuery.data || evidenceQuery.data.length === 0 ? (
        <EmptyState
          title="No Evidence Records Found"
          description="Upload supporting documents in New Decision or load the demonstration dataset to inspect evidence provenance."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {evidenceQuery.data.map((ev) => (
            <div
              key={ev.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <FileSearch className="w-4 h-4 text-cyan-500" />
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">
                      {ev.source_name}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {ev.source_type} {ev.file_name ? `• ${ev.file_name} (${formatBytes(ev.file_size)})` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <StatusBadge value={ev.category} />
                  <StatusBadge value={ev.verification_status} />
                  <StatusBadge value={ev.fact_type} />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-850 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="font-medium text-slate-700 dark:text-slate-200">
                  Normalized Facts: {ev.normalized_value_summary || "None"}
                </div>
                <div className="text-[11px] text-slate-500 line-clamp-2">
                  Raw excerpt: {ev.original_value_summary}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div>
                    Reliability:{" "}
                    <span className="font-mono font-semibold text-cyan-500">
                      {(ev.reliability_score * 100).toFixed(0)}%
                    </span>{" "}
                    • Extraction:{" "}
                    <span className="font-mono">{(ev.extraction_confidence * 100).toFixed(0)}%</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    SHA-256: {truncateHash(ev.file_hash_sha256, 12)} • {formatDateTime(ev.upload_timestamp)}
                  </div>
                </div>

                {ev.verification_status !== "INDEPENDENTLY_VERIFIED" && (
                  <button
                    onClick={() => verifyMut.mutate({ id: ev.id, status: "INDEPENDENTLY_VERIFIED" })}
                    disabled={verifyMut.isPending}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 text-[11px] font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark Independently Verified
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Visual Conflict Panel */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-500" />
          Cross-Source Conflict Detection Panel ({conflictsQuery.data?.length || 0})
        </h2>
        {!conflictsQuery.data || conflictsQuery.data.length === 0 ? (
          <p className="text-xs text-slate-500">No evidence conflicts recorded.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {conflictsQuery.data.map((c) => (
              <div
                key={c.id}
                className="p-3.5 rounded-xl border border-rose-500/25 bg-rose-500/5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-rose-500">{c.title}</span>
                  <div className="flex gap-1.5">
                    <StatusBadge value={c.severity} />
                    <StatusBadge value={c.resolution_status} />
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{c.explanation}</p>
                <p className="text-[11px] text-cyan-500">Next action: {c.recommended_action}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
