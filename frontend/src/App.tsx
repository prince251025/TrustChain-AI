import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AppShell } from "./components/layout/AppShell";
import { Dashboard } from "./pages/Dashboard";
import { NewDecision } from "./pages/NewDecision";
import { DecisionHistory } from "./pages/DecisionHistory";
import { DecisionDetails } from "./pages/DecisionDetails";
import { EvidenceExplorer } from "./pages/EvidenceExplorer";
import { EvidenceGraph } from "./pages/EvidenceGraph";
import { AuditTrails } from "./pages/AuditTrails";
import { OutcomeFeedback } from "./pages/OutcomeFeedback";
import { ErrorAttribution } from "./pages/ErrorAttribution";
import { Analytics } from "./pages/Analytics";
import { Settings } from "./pages/Settings";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/new-decision" element={<NewDecision />} />
              <Route path="/decisions" element={<DecisionHistory />} />
              <Route path="/decisions/:id" element={<DecisionDetails />} />
              <Route path="/evidence" element={<EvidenceExplorer />} />
              <Route path="/graph" element={<EvidenceGraph />} />
              <Route path="/graph/:decisionId" element={<EvidenceGraph />} />
              <Route path="/audit" element={<AuditTrails />} />
              <Route path="/feedback" element={<OutcomeFeedback />} />
              <Route path="/errors" element={<ErrorAttribution />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
