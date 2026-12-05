import React, { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  GitBranch,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { auditApi, decisionsApi } from "../services/decisions";
import { evidenceApi } from "../services/evidence";
import { API_BASE_URL } from "../services/api";
import { ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";
import { ConfidenceBreakdownCard } from "../components/decisions/ConfidenceBreakdownCard";
import type { AuditVerification } from "../types";
import { formatDateTime, formatINR, truncateHash } from "../utils/formatters";

export const DecisionDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [verification, setVerification] = useState<AuditVerification | null>(null);
  const [copied, setCopied] = useState(false);

  const decisionQuery = useQuery({
    queryKey: ["decision", id],
    queryFn: () => decisionsApi.get(id!),
    enabled: Boolean(id),
  });

  const conflictsQuery = useQuery({
    queryKey: ["decision-conflicts", id],
    queryFn: () => decisionsApi.getConflicts(id!),
    enabled: Boolean(id),
  });

  const auditQuery = useQuery({
    queryKey: ["decision-audit", id],
    queryFn: () => decisionsApi.getAudit(id!),
    enabled: Boolean(id),
  });

  const evidenceQuery = useQuery({
    queryKey: ["app-evidence", decisionQuery.data?.application_id],
    queryFn: () => evidenceApi.listForApplication(decisionQuery.data!.application_id),
    enabled: Boolean(decisionQuery.data?.application_id),
  });

  const verifyMut = useMutation({
    mutationFn: (auditId: string) => auditApi.verify(auditId),
    onSuccess: (res) => setVerification(res),
  });

  const resolveConflictMut = useMutation({
    mutationFn: ({ cid, status }: { cid: string; status: string }) =>
      evidenceApi.updateConflict(cid, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["decision-conflicts", id] });
    },
  });

  if (decisionQuery.isLoading) return <LoadingState label="Loading decision audit dossier..." />;
  if (decisionQuery.isError)
    return <ErrorState message={(decisionQuery.error as Error).message} />;

  const dec = decisionQuery.data!;
  const conflicts = conflictsQuery.data || [];
  const audit = auditQuery.data;
  const evidence = evidenceQuery.data || [];

  const copyAuditId = () => {
    if (!audit) return;
    navigator.clipboard.writeText(audit.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-6 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={dec.result} size="md" />
            <span className="text-xs font-mono text-cyan-500">{dec.application_code}</span>
            {dec.is_demo && <StatusBadge value="DEMO_DATA" />}
            <span className="text-xs text-slate-500">{formatDateTime(dec.created_at)}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {dec.applicant_name} — {formatINR(dec.requested_amount)}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl">{dec.explanation}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => navigate(`/graph/${dec.id}`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500"
          >
            <GitBranch className="w-4 h-4" /> Evidence Graph
          </button>
          <button
            onClick={() => navigate(`/feedback?decision_id=${dec.id}`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-navy-850"
          >
            Submit Actual Outcome
          </button>
        </div>
      </div>

      {/* Explainable Confidence */}
      <ConfidenceBreakdownCard
        score={dec.confidence_score}
        level={dec.confidence_level}
        calibrationStatus={dec.calibration_status}
        breakdown={dec.confidence_breakdown_json}
      />

      {/* Conflicts & Policies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            Detected Conflicts ({conflicts.length})
          </h3>
          {conflicts.length === 0 ? (
            <p className="text-xs text-slate-500">Zero conflicts detected across evidence sources.</p>
          ) : (
            conflicts.map((c) => (
              <div
                key={c.id}
                className="p-3.5 rounded-xl border border-rose-500/25 bg-rose-500/5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-rose-500">{c.title}</span>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge value={c.severity} />
                    <StatusBadge value={c.resolution_status} />
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{c.explanation}</p>
                <p className="text-[11px] text-slate-500">
                  <strong>Impact:</strong> {c.potential_impact}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-cyan-500">{c.recommended_action}</span>
                  {c.resolution_status === "UNRESOLVED" && (
                    <button
                      onClick={() => resolveConflictMut.mutate({ cid: c.id, status: "RESOLVED" })}
                      className="text-[11px] px-2 py-1 rounded bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25"
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            Policy Evaluations ({dec.policy_version_snapshot})
          </h3>
          <div className="space-y-2">
            {dec.policy_evaluations_json.map((p) => (
              <div
                key={p.policy_code}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-850/60 flex items-start justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold">
                    <span className="font-mono text-cyan-500 mr-1.5">{p.policy_code}</span>
                    {p.name}
                    <span className="ml-2 text-[10px] text-slate-500">({p.severity})</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {p.explanation}
                  </div>
                </div>
                <StatusBadge value={p.result} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Evidence Provenance */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Evidence & Source Provenance ({evidence.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {evidence.map((ev) => (
            <div
              key={ev.id}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-850/50 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  {ev.source_name}
                </span>
                <div className="flex gap-1.5">
                  <StatusBadge value={ev.category} />
                  <StatusBadge value={ev.verification_status} />
                </div>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {ev.normalized_value_summary || ev.original_value_summary}
              </div>
              <div className="text-[11px] font-mono text-slate-500 flex justify-between">
                <span>Reliability: {(ev.reliability_score * 100).toFixed(0)}%</span>
                <span>{ev.file_hash_sha256 ? `SHA256: ${truncateHash(ev.file_hash_sha256, 10)}` : ev.fact_type}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tamper-Evident Audit Trail */}
      {audit && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-500" />
                Tamper-Evident Audit Trail (Seq #{audit.sequence_number})
              </h3>
              <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                Audit ID: {audit.id} • Hash: {truncateHash(audit.record_hash, 16)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={copyAuditId}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-navy-850"
              >
                <Copy className="w-3.5 h-3.5" /> {copied ? "Copied!" : "Copy Audit ID"}
              </button>
              <a
                href={`${API_BASE_URL}/audit/${audit.id}/export`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-navy-850"
              >
                <Download className="w-3.5 h-3.5" /> Download JSON
              </a>
              <a
                href={`${API_BASE_URL}/audit/${audit.id}/report`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-navy-850"
              >
                <FileCheck2 className="w-3.5 h-3.5" /> Audit Report (.md)
              </a>
              <button
                onClick={() => verifyMut.mutate(audit.id)}
                disabled={verifyMut.isPending}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {verifyMut.isPending ? "Verifying..." : "Verify Hash Integrity"}
              </button>
            </div>
          </div>

          {verification && (
            <div
              className={`p-4 rounded-xl border text-xs space-y-1.5 ${
                verification.overall_valid
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-200"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-200"
              }`}
            >
              <div className="font-semibold">{verification.details}</div>
              <div className="font-mono text-[11px] break-all">
                Stored: {verification.stored_hash} | Recomputed: {verification.recomputed_hash}
              </div>
              <div className="text-[11px] opacity-85">{verification.limitations_note}</div>
            </div>
          )}

          <pre className="p-4 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-80">
            {JSON.stringify(audit.payload_json, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};
