import React from "react";
import { Info, ShieldAlert, TrendingUp } from "lucide-react";
import type { ConfidenceBreakdown } from "../../types";
import { StatusBadge } from "../common/StatusBadge";

interface Props {
  score: number;
  level: string;
  calibrationStatus: string;
  breakdown: ConfidenceBreakdown;
}

export const ConfidenceBreakdownCard: React.FC<Props> = ({
  score,
  level,
  calibrationStatus,
  breakdown,
}) => {
  const positive = breakdown?.positive_contributions || [];
  const deductions = breakdown?.deductions || [];

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-cyan-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Explainable Confidence Breakdown
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {breakdown?.calibration_note || "Weighted factor decomposition"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge value={level} />
          <StatusBadge value={calibrationStatus} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-850 border border-slate-200 dark:border-slate-800 text-center">
          <div className="text-3xl font-bold text-slate-900 dark:text-white">{score.toFixed(1)}%</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Effective Confidence Score
          </div>
          {breakdown?.calibrated_score !== null && breakdown?.calibrated_score !== undefined ? (
            <div className="mt-2 text-[11px] text-cyan-600 dark:text-cyan-400">
              Raw score: {breakdown.raw_uncalibrated_score?.toFixed(1)}% → Calibrated: {breakdown.calibrated_score.toFixed(1)}%
            </div>
          ) : (
            <div className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">
              Uncalibrated (Calibration data insufficient)
            </div>
          )}
        </div>

        <div className="lg:col-span-2 space-y-2.5">
          {positive.map((f) => {
            const pct = f.weight_max ? Math.min(100, ((f.score || 0) / f.weight_max) * 100) : 0;
            return (
              <div key={f.factor}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700 dark:text-slate-200">{f.factor}</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    +{f.score?.toFixed(1)} / {f.weight_max}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{f.detail}</p>
              </div>
            );
          })}
        </div>
      </div>

      {deductions.some((d) => (d.penalty || 0) < 0) && (
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" /> Confidence Penalties Applied
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {deductions
              .filter((d) => (d.penalty || 0) < 0)
              .map((d) => (
                <div
                  key={d.factor}
                  className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-medium text-rose-700 dark:text-rose-300">{d.factor}</div>
                    <div className="text-[11px] text-rose-600/80 dark:text-rose-200/75">{d.detail}</div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                    {d.penalty?.toFixed(1)}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="mt-4 p-2.5 rounded-lg bg-slate-100 dark:bg-navy-850/60 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400">
        <Info className="w-3.5 h-3.5 text-cyan-500 shrink-0 mt-0.5" />
        <span>
          {breakdown?.disclaimer ||
            "Confidence reflects evidence completeness, agreement, and reliability — not probability of repayment."}
        </span>
      </div>
    </div>
  );
};
