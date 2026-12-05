import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Save, Settings as SettingsIcon, Shield } from "lucide-react";
import { policiesApi } from "../services/decisions";
import { settingsApi } from "../services/feedback";
import { ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";

export const Settings: React.FC = () => {
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ["system-settings"],
    queryFn: settingsApi.get,
  });

  const policiesQuery = useQuery({
    queryKey: ["policies"],
    queryFn: policiesApi.list,
  });

  const [highThr, setHighThr] = useState("80");
  const [medThr, setMedThr] = useState("60");
  const [minCalSamples, setMinCalSamples] = useState("5");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (settingsQuery.data) {
      setHighThr(String(settingsQuery.data.confidence_high_threshold));
      setMedThr(String(settingsQuery.data.confidence_medium_threshold));
      setMinCalSamples(String(settingsQuery.data.calibration_min_samples));
    }
  }, [settingsQuery.data]);

  const saveSettingsMut = useMutation({
    mutationFn: () =>
      settingsApi.update({
        confidence_high_threshold: Number(highThr),
        confidence_medium_threshold: Number(medThr),
        calibration_min_samples: Number(minCalSamples),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["system-settings"] });
      setSavedMsg("Confidence & calibration settings updated.");
      setTimeout(() => setSavedMsg(null), 3000);
    },
  });

  const togglePolicyMut = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      policiesApi.update(id, { is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["policies"] }),
  });

  if (settingsQuery.isLoading || policiesQuery.isLoading) return <LoadingState />;
  if (settingsQuery.isError) return <ErrorState message={(settingsQuery.error as Error).message} />;

  const sys = settingsQuery.data!;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-cyan-500" />
          System & Policy Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Configure demonstration confidence thresholds, calibration requirements, and versioned lending policies.
        </p>
      </div>

      {/* Threshold Settings */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Confidence Thresholds & Runtime Environment</h3>
          <div className="flex gap-2 text-[11px] font-mono">
            <span className="px-2 py-1 rounded bg-slate-100 dark:bg-navy-850">
              DB: {sys.database_dialect.toUpperCase()}
            </span>
            <span className="px-2 py-1 rounded bg-slate-100 dark:bg-navy-850">
              LLM: {sys.llm_enabled ? sys.llm_provider : "Deterministic Demo Mode"}
            </span>
          </div>
        </div>

        {savedMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {savedMsg}
          </div>
        )}

        {saveSettingsMut.isError && <ErrorState message={(saveSettingsMut.error as Error).message} />}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              High Confidence Threshold (≥ %)
            </label>
            <input
              type="number"
              value={highThr}
              onChange={(e) => setHighThr(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Medium Confidence Threshold (≥ %)
            </label>
            <input
              type="number"
              value={medThr}
              onChange={(e) => setMedThr(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Min Outcomes for Calibration
            </label>
            <input
              type="number"
              value={minCalSamples}
              onChange={(e) => setMinCalSamples(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-navy-850 text-sm font-mono"
            />
          </div>
        </div>

        <button
          onClick={() => saveSettingsMut.mutate()}
          disabled={saveSettingsMut.isPending}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500"
        >
          <Save className="w-4 h-4" /> Save Thresholds
        </button>
      </div>

      {/* Policies */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-5 space-y-3">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-500" />
          Configurable Policy Rules (Versioned)
        </h3>
        <div className="space-y-2.5">
          {(policiesQuery.data || []).map((p) => (
            <div
              key={p.id}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-850/60 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-cyan-500">{p.policy_code}</span>
                  <span className="text-sm font-semibold">{p.name}</span>
                  <StatusBadge value={p.severity} />
                  <span className="text-[11px] font-mono text-slate-500">v{p.version}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{p.description}</p>
                <div className="text-[11px] font-mono text-slate-500">
                  Condition: {p.condition_text} | Config: {JSON.stringify(p.threshold_config_json)}
                </div>
              </div>

              <button
                onClick={() => togglePolicyMut.mutate({ id: p.id, is_active: !p.is_active })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  p.is_active
                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                    : "bg-slate-500/15 text-slate-400 border-slate-600"
                }`}
              >
                {p.is_active ? "Active" : "Disabled"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
