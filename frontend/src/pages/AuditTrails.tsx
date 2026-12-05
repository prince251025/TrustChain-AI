import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Copy, Download, FileCheck2, Lock, ShieldCheck } from "lucide-react";
import { auditApi } from "../services/decisions";
import { API_BASE_URL } from "../services/api";
import { EmptyState, ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";
import type { AuditRecord, AuditVerification } from "../types";
import { formatDateTime, truncateHash } from "../utils/formatters";

export const AuditTrails: React.FC = () => {
  const [selected, setSelected] = useState<AuditRecord | null>(null);
  const [verifMap, setVerifMap] = useState<Record<string, AuditVerification>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["audit-records"],
    queryFn: () => auditApi.list(),
  });

  const verifyMut = useMutation({
    mutationFn: (id: string) => auditApi.verify(id),
    onSuccess: (res) => {
      setVerifMap((prev) => ({ ...prev, [res.audit_id]: res }));
    },
  });

  const copyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Lock className="w-6 h-6 text-emerald-500" />
          Machine-Readable Audit Trails
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          SHA-256 hash-chained decision and outcome events with cryptographic integrity verification and JSON/Markdown export.
        </p>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : !data || data.length === 0 ? (
        <EmptyState
          title="No Audit Records Found"
          description="Generate a loan decision or load the demonstration dataset to inspect immutable audit chains."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-2 space-y-3 max-h-[700px] overflow-y-auto pr-1">
            {data.map((rec) => {
              const v = verifMap[rec.id];
              return (
                <div
                  key={rec.id}
                  onClick={() => setSelected(rec)}
                  className={`p-4 rounded-2xl border cursor-pointer transition ${
                    selected?.id === rec.id
                      ? "border-cyan-500 bg-cyan-500/10"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 hover:border-cyan-500/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-cyan-500">
                      Seq #{rec.sequence_number} • {rec.event_type}
                    </span>
                    {v && (
                      <StatusBadge value={v.overall_valid ? "VERIFIED" : "FAIL"} />
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    Hash: {truncateHash(rec.record_hash, 12)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Prev: {rec.previous_hash === "GENESIS" ? "GENESIS" : truncateHash(rec.previous_hash, 12)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">{formatDateTime(rec.created_at)}</div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-4">
            {!selected ? (
              <div className="py-20 text-center text-xs text-slate-500">
                Select an audit event on the left to inspect its JSON trace, verify SHA-256 chain integrity, or download reports.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Audit Event #{selected.sequence_number} ({selected.event_type})
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">ID: {selected.id}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => copyId(selected.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                    >
                      <Copy className="w-3.5 h-3.5" /> {copiedId === selected.id ? "Copied" : "Copy ID"}
                    </button>
                    <a
                      href={`${API_BASE_URL}/audit/${selected.id}/export`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" /> JSON
                    </a>
                    <a
                      href={`${API_BASE_URL}/audit/${selected.id}/report`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" /> Report
                    </a>
                    <button
                      onClick={() => verifyMut.mutate(selected.id)}
                      disabled={verifyMut.isPending}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Verify Integrity
                    </button>
                  </div>
                </div>

                {verifMap[selected.id] && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                      verifMap[selected.id].overall_valid
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                        : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                    }`}
                  >
                    <div className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      {verifMap[selected.id].details}
                    </div>
                    <div className="text-[11px] opacity-85">{verifMap[selected.id].limitations_note}</div>
                  </div>
                )}

                <pre className="p-4 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-auto max-h-[500px]">
                  {JSON.stringify(selected.payload_json, null, 2)}
                </pre>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
