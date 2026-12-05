import React, { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  PlusCircle,
  History,
  FileSearch,
  GitBranch,
  FileCheck2,
  MessageSquarePlus,
  AlertOctagon,
  BarChart3,
  Settings,
  Shield,
  Sun,
  Moon,
  HelpCircle,
  Sparkles,
  Trash2,
  Menu,
  X,
  Play,
} from "lucide-react";
import { useTheme } from "../../contexts/ThemeContext";
import { demoApi } from "../../services/feedback";
import { BACKEND_ROOT_URL } from "../../services/api";
import { ConfirmModal, HowItWorksModal } from "../common/States";

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/new-decision", label: "New Decision", icon: PlusCircle },
  { to: "/decisions", label: "Decision History", icon: History },
  { to: "/evidence", label: "Evidence Explorer", icon: FileSearch },
  { to: "/graph", label: "Evidence Graph", icon: GitBranch },
  { to: "/audit", label: "Audit Trails", icon: FileCheck2 },
  { to: "/feedback", label: "Outcome Feedback", icon: MessageSquarePlus },
  { to: "/errors", label: "Error Attribution", icon: AlertOctagon },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/settings", label: "System Settings", icon: Settings },
];

export const AppShell: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const healthQuery = useQuery({
    queryKey: ["backend-health"],
    queryFn: async () => {
      const res = await fetch(`${BACKEND_ROOT_URL}/health`);
      if (!res.ok) throw new Error("Offline");
      return res.json();
    },
    refetchInterval: 30000,
    retry: 1,
  });

  const showToast = (type: "ok" | "err", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4500);
  };

  const invalidateAll = () => {
    queryClient.invalidateQueries();
  };

  const loadDemoMut = useMutation({
    mutationFn: () => demoApi.load(true),
    onSuccess: (data) => {
      invalidateAll();
      showToast("ok", data.message);
    },
    onError: (e: Error) => showToast("err", e.message),
  });

  const runDemoMut = useMutation({
    mutationFn: () => demoApi.runAll(),
    onSuccess: (data) => {
      invalidateAll();
      showToast("ok", data.message);
    },
    onError: (e: Error) => showToast("err", e.message),
  });

  const clearDemoMut = useMutation({
    mutationFn: () => demoApi.clear(),
    onSuccess: (data) => {
      setClearConfirmOpen(false);
      invalidateAll();
      showToast("ok", data.message);
    },
    onError: (e: Error) => {
      setClearConfirmOpen(false);
      showToast("err", e.message);
    },
  });

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 via-cyan-500 to-violet-600 flex items-center justify-center shadow-md shadow-cyan-500/20">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              TrustChain AI
            </div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
              Self-Auditing Engine
            </div>
          </div>
        </div>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1 rounded-lg text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? "bg-blue-600/15 text-blue-600 dark:text-cyan-300 border border-blue-500/30"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-850 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent"
              }`
            }
          >
            <item.icon className="w-4 h-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5">
        <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-navy-850 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Local Demo Workspace</span>
            <span
              className={`w-2 h-2 rounded-full ${
                healthQuery.isSuccess ? "bg-emerald-500" : "bg-rose-500"
              }`}
              title={healthQuery.isSuccess ? "Backend API Connected" : "Backend Offline"}
            />
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
            {healthQuery.data?.llm_enabled
              ? "LLM Explanations: Enabled"
              : "Deterministic Mode (No API Key Required)"}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-navy-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-navy-900/95">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-navy-900 border-r border-slate-200 dark:border-slate-800 z-50">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/80 bg-white/85 dark:bg-navy-950/85 backdrop-blur-md px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Every Decision Has Evidence. Every Outcome Builds Trust.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => loadDemoMut.mutate()}
              disabled={loadDemoMut.isPending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-gradient-to-r from-blue-600 to-cyan-600 text-white hover:from-blue-500 hover:to-cyan-500 transition disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {loadDemoMut.isPending ? "Loading Demo..." : "Load Demo Dataset"}
            </button>
            <button
              onClick={() => runDemoMut.mutate()}
              disabled={runDemoMut.isPending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-850 transition disabled:opacity-60"
              title="Run decision engine on any pending demo applications"
            >
              <Play className="w-3.5 h-3.5 text-emerald-500" />
              Run All Demo Decisions
            </button>
            <button
              onClick={() => setClearConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-500 hover:border-rose-500/40 transition"
              title="Clear demo records only"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Demo
            </button>
            <button
              onClick={() => setHowItWorksOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-850"
            >
              <HelpCircle className="w-3.5 h-3.5 text-cyan-500" />
              How It Works
            </button>
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-850"
            >
              {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>
          </div>
        </header>

        {toast && (
          <div className="px-4 lg:px-6 pt-3">
            <div
              className={`rounded-xl px-4 py-2.5 text-xs font-medium border flex items-center justify-between ${
                toast.type === "ok"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
              }`}
            >
              <span>{toast.msg}</span>
              <button onClick={() => setToast(null)} className="ml-4 opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <HowItWorksModal open={howItWorksOpen} onClose={() => setHowItWorksOpen(false)} />
      <ConfirmModal
        open={clearConfirmOpen}
        title="Clear Demonstration Dataset?"
        description="This deletes only records flagged as DEMO DATA. Your manually created loan applications, uploaded documents, decisions, and feedback remain untouched."
        confirmLabel="Clear Demo Data"
        loading={clearDemoMut.isPending}
        onConfirm={() => clearDemoMut.mutate()}
        onCancel={() => setClearConfirmOpen(false)}
      />
    </div>
  );
};
