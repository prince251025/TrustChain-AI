import React from "react";

export const StatusBadge: React.FC<{ value: string; size?: "sm" | "md" }> = ({
  value,
  size = "sm",
}) => {
  const norm = (value || "").toUpperCase();
  let cls = "bg-slate-500/15 text-slate-300 border-slate-500/30";

  if (
    ["APPROVE", "PASS", "SUCCESS", "INDEPENDENTLY_VERIFIED", "ACTIVE", "CONFIRMED", "PAID_ON_TIME", "VERIFIED"].includes(
      norm
    )
  ) {
    cls = "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 dark:text-emerald-300 text-emerald-700";
  } else if (
    ["NEEDS_REVIEW", "WARNING", "MEDIUM", "PENDING", "PARTIAL_SUCCESS", "VALIDATED", "HYPOTHESIS", "UNDER_REVIEW"].includes(
      norm
    )
  ) {
    cls = "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30";
  } else if (
    ["REJECT", "FAIL", "FAILURE", "HIGH", "CRITICAL", "DEFAULTED", "DELINQUENT", "UNRESOLVED"].includes(norm)
  ) {
    cls = "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30";
  } else if (["PARSED", "CALIBRATION_ACTIVE", "CALIBRATED", "OBSERVED", "LOW"].includes(norm)) {
    cls = "bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/30";
  } else if (["UPLOADED", "UNVERIFIED_CLAIM", "INSUFFICIENT_DATA", "INSUFFICIENT_EVIDENCE"].includes(norm)) {
    cls = "bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30";
  }

  const padding = size === "md" ? "px-3 py-1 text-xs" : "px-2 py-0.5 text-[11px]";
  return (
    <span
      className={`inline-flex items-center font-medium rounded-full border tracking-wide ${padding} ${cls}`}
    >
      {norm.replace(/_/g, " ")}
    </span>
  );
};
