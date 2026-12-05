import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";

// Mock fetch cleanly for unit tests
const mockFetch = vi.fn();
globalThis.fetch = mockFetch as unknown as typeof fetch;

function setupFetchMocks() {
  mockFetch.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/health")) {
      return new Response(
        JSON.stringify({ status: "healthy", demo_mode: true, llm_enabled: false }),
        { status: 200 }
      );
    }
    if (url.includes("/analytics/overview")) {
      return new Response(
        JSON.stringify({
          kpis: {
            total_decisions: 2,
            approved_decisions: 1,
            rejected_decisions: 0,
            needs_review_decisions: 1,
            evidence_conflicts_detected: 1,
            missing_information_alerts: 0,
            average_confidence: 81.5,
            prediction_accuracy: 100.0,
            matured_outcomes_count: 1,
            pending_outcome_feedback: 1,
            total_evidence_items: 5,
          },
          calibration_status: "INSUFFICIENT_DATA",
          confidence_distribution: [{ range: "80-100%", count: 1 }],
          decision_trends: [{ date: "2026-12-06", APPROVE: 1, REJECT: 0, NEEDS_REVIEW: 1, total: 2 }],
          outcome_breakdown: [{ outcome: "SUCCESS", count: 1 }],
          recent_decisions: [
            {
              id: "dec-1",
              application_id: "app-1",
              application_code: "DEMO-2026-002",
              applicant_name: "Rahul Sharma",
              requested_amount: 500000,
              result: "NEEDS_REVIEW",
              confidence_score: 71.2,
              confidence_level: "MEDIUM",
              is_demo: true,
              created_at: "2026-12-06T00:00:00Z",
            },
          ],
          recent_audit_events: [
            {
              audit_id: "aud-1",
              decision_id: "dec-1",
              sequence_number: 1,
              event_type: "DECISION_CREATED",
              record_hash: "abc123def456",
              created_at: "2026-12-06T00:00:00Z",
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes("/decisions")) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
}

describe("TrustChain AI Frontend", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    setupFetchMocks();
    window.history.pushState({}, "", "/");
  });

  it("renders dashboard KPIs and recent decisions from API", async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("Decision Intelligence Overview")).toBeInTheDocument();
    });
    expect(screen.getByText("Rahul Sharma")).toBeInTheDocument();
    expect(screen.getByText("81.5%")).toBeInTheDocument();
  });

  it("navigates to New Decision and validates form", async () => {
    const user = userEvent.setup();
    render(<App />);
    const newDecisionNav = await screen.findByText("New Decision");
    await user.click(newDecisionNav);

    await waitFor(() => {
      expect(screen.getByText("New Loan Decision Workflow")).toBeInTheDocument();
    });

    const prefillBtn = screen.getByText("Prefill Rahul Sharma Demo Profile");
    await user.click(prefillBtn);
    expect(screen.getByDisplayValue("Rahul Sharma")).toBeInTheDocument();
  });

  it("opens How TrustChain Works modal", async () => {
    const user = userEvent.setup();
    render(<App />);
    const howBtn = await screen.findByText("How It Works");
    await user.click(howBtn);
    expect(screen.getByText("How TrustChain AI Works")).toBeInTheDocument();
  });
});
