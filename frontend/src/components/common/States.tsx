import React from "react";
import {
  AlertTriangle,
  Database,
  HelpCircle,
  Loader2,
  X,
  CheckCircle2,
  GitBranch,
  ShieldCheck,
  FileSearch,
  RefreshCw,
} from "lucide-react";

export const LoadingState: React.FC<{ label?: string }> = ({ label = "Loading TrustChain telemetry..." }) => (
  <div className="flex flex-col items-center justify-center py-16 text-slate-500 dark:text-slate-400">
    <Loader2 className="w-8 h-8 animate-spin text-cyan-500 mb-3" />
    <p className="text-sm font-medium">{label}</p>
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
    <div className="flex items-start gap-3">
      <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
      <div>
        <h3 className="text-sm font-semibold text-rose-600 dark:text-rose-300">Operation Failed</h3>
        <p className="text-sm text-rose-700/90 dark:text-rose-200/80 mt-0.5">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button
        onClick={onRetry}
        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-500 transition"
      >
        Retry
      </button>
    )}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700/80 bg-white/60 dark:bg-navy-900/50 p-10 text-center">
    <div className="mx-auto w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center mb-4">
      <Database className="w-6 h-6 text-cyan-500" />
    </div>
    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
    <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1.5">{description}</p>
    {action && <div className="mt-5 flex justify-center gap-3">{action}</div>}
  </div>
);

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}> = ({ open, title, description, confirmLabel = "Confirm", onConfirm, onCancel, loading }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 p-6 shadow-2xl">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{title}</h3>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{description}</p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-60"
          >
            {loading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const HowItWorksModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  if (!open) return null;
  const steps = [
    {
      icon: FileSearch,
      title: "1. Multi-Source Evidence & Provenance",
      desc: "Documents (PDF, CSV, XLSX, JSON, TXT) are hashed with SHA-256, parsed for normalized facts, and scored for source reliability. Uploaded files are never auto-marked as externally verified.",
    },
    {
      icon: AlertTriangle,
      title: "2. Conflict & Missing Evidence Detection",
      desc: "Cross-source checks compare stated application claims against documents (e.g., ₹50,000 salary slip vs ₹48,000 bank credit) and flag missing mandatory evidence categories.",
    },
    {
      icon: ShieldCheck,
      title: "3. Policy Constraints & Explainable Confidence",
      desc: "Mandatory lending policies cannot be overridden by high confidence. Confidence is decomposed into transparent positive weights and explicit conflict/missing penalties.",
    },
    {
      icon: GitBranch,
      title: "4. Interactive Evidence Graph & Hash-Chained Audit",
      desc: "NetworkX builds a traceable graph from applicant to decision and outcome, while every decision emits a SHA-256 hash-chained JSON audit record.",
    },
    {
      icon: RefreshCw,
      title: "5. Controlled Outcome Feedback & Error Attribution",
      desc: "Matured real-world outcomes are recorded as immutable events, triggering root-cause error attribution and versioned isotonic calibration once sufficient labeled samples exist.",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-cyan-500" />
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">How TrustChain AI Works</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every Decision Has Evidence. Every Outcome Builds Trust.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {steps.map((s) => (
            <div
              key={s.title}
              className="flex gap-3.5 p-4 rounded-xl bg-slate-50 dark:bg-navy-850/70 border border-slate-200 dark:border-slate-800"
            >
              <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
                <s.icon className="w-4 h-4 text-cyan-500" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{s.title}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          <p className="text-xs text-emerald-800 dark:text-emerald-200">
            <strong>Demonstration Transparency:</strong> Loan scenarios run locally with deterministic Python analysis
            without external paid APIs and never use protected personal characteristics.
          </p>
        </div>
      </div>
    </div>
  );
};
