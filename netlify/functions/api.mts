import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";
import { randomUUID } from "node:crypto";
import {
  calculateReliability,
  computeAuditHash,
  ensureApplicantFormEvidence,
  initialState,
  parseUploadedDocument,
  runDecisionPipeline,
  sha256Bytes,
  sha256Text,
  submitOutcome,
  type StoreState,
} from "./engine";

const STORE_KEY = "trustchain-db-v1";

async function loadState(): Promise<StoreState> {
  const store = getStore("trustchain-state");
  const data = await store.get(STORE_KEY, { type: "json" });
  if (!data) {
    const fresh = initialState();
    await store.setJSON(STORE_KEY, fresh);
    return fresh;
  }
  return data as StoreState;
}

async function saveState(state: StoreState): Promise<void> {
  const store = getStore("trustchain-state");
  await store.setJSON(STORE_KEY, state);
}

function jsonRes(body: any, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function enrichDecision(state: StoreState, d: any) {
  const app = state.applications.find((a) => a.id === d.application_id);
  const confCount = state.conflicts.filter((c) => c.decision_id === d.id).length;
  const evCount = state.evidence.filter((e) => e.application_id === d.application_id && e.source_type !== "APPLICANT_FORM").length;
  const outs = state.outcomes.filter((o) => o.decision_id === d.id);
  const latestOut = outs[outs.length - 1];
  return {
    ...d,
    applicant_name: app?.applicant_name ?? null,
    application_code: app?.application_code ?? null,
    requested_amount: app?.requested_amount ?? null,
    conflicts_count: confCount,
    evidence_count: evCount,
    latest_outcome: latestOut?.actual_outcome ?? null,
  };
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString();
}

const DEMO_CASES = [
  {
    code: "DEMO-2026-001", name: "Ananya Iyer", req: 450000, inc: 85000, emp: "SALARIED", dur: 42, score: 805, debt: 50000, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Verified Payroll Slip (TechNova)", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.95, 18, [{ key: "monthly_income", value: 85000, unit: "INR", raw_text: "Net Salary: ₹85,000", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["FINANCIAL", "HDFC Bank Statement CSV", "CSV_STATEMENT", "INDEPENDENTLY_VERIFIED", 0.96, 12, [{ key: "monthly_income", value: 85000, unit: "INR", raw_text: "Salary credit ₹85,000", fact_type: "OBSERVED", confidence: 0.96 }]],
      ["CREDIT", "CIBIL Bureau Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.97, 10, [{ key: "credit_score", value: 805, unit: "POINTS", raw_text: "CIBIL Score: 805", fact_type: "OBSERVED", confidence: 0.97 }, { key: "existing_debt", value: 50000, unit: "INR", raw_text: "Debt: ₹50,000", fact_type: "OBSERVED", confidence: 0.96 }]],
      ["IDENTITY", "National ID & PAN Verification", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 25, [{ key: "identity_verified", value: true, unit: null, raw_text: "KYC confirmed", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["EMPLOYMENT", "HR Employment Letter", "PDF_DOCUMENT", "VALIDATED", 0.91, 20, [{ key: "employment_duration_months", value: 42, unit: "MONTHS", raw_text: "42 months", fact_type: "OBSERVED", confidence: 0.91 }]],
    ],
    outcome: { actual_outcome: "SUCCESS", repayment_status: "PAID_ON_TIME", financial_loss: 0, feedback_notes: "Loan repaid smoothly over 6-month observation window." },
  },
  {
    code: "DEMO-2026-002", name: "Rahul Sharma", req: 500000, inc: 50000, emp: "SALARIED", dur: 28, score: 780, debt: 100000, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Salary Slip PDF (March)", "PDF_DOCUMENT", "PARSED", 0.9, 15, [{ key: "monthly_income", value: 50000, unit: "INR", raw_text: "Monthly Salary: ₹50,000", fact_type: "OBSERVED", confidence: 0.9 }]],
      ["FINANCIAL", "Bank Statement CSV (Salary Credits)", "CSV_STATEMENT", "VALIDATED", 0.94, 10, [{ key: "monthly_income", value: 48000, unit: "INR", raw_text: "NEFT Salary Credit: ₹48,000", fact_type: "OBSERVED", confidence: 0.94 }]],
      ["CREDIT", "Experian Credit Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 14, [{ key: "credit_score", value: 780, unit: "POINTS", raw_text: "Score 780", fact_type: "OBSERVED", confidence: 0.95 }, { key: "existing_debt", value: 100000, unit: "INR", raw_text: "Loan ₹1,00,000", fact_type: "OBSERVED", confidence: 0.94 }]],
      ["IDENTITY", "Government ID Extract", "JSON_REPORT", "VALIDATED", 0.92, 30, [{ key: "identity_verified", value: true, unit: null, raw_text: "Matched", fact_type: "OBSERVED", confidence: 0.92 }]],
      ["EMPLOYMENT", "Employer Verification Note", "TXT_NOTE", "PARSED", 0.85, 22, [{ key: "employment_duration_months", value: 28, unit: "MONTHS", raw_text: "28 months", fact_type: "OBSERVED", confidence: 0.85 }]],
    ],
    outcome: null,
  },
  {
    code: "DEMO-2026-003", name: "Vikram Desai", req: 350000, inc: 65000, emp: "SELF_EMPLOYED", dur: 30, score: 745, debt: 40000, rep: "SUCCESSFUL",
    ev: [["IDENTITY", "Passport Scan Metadata", "PDF_DOCUMENT", "PARSED", 0.88, 25, [{ key: "identity_verified", value: true, unit: null, raw_text: "Identity parsed", fact_type: "OBSERVED", confidence: 0.88 }]]],
    outcome: null,
  },
  {
    code: "DEMO-2026-004", name: "Karan Malhotra", req: 600000, inc: 95000, emp: "SALARIED", dur: 36, score: 770, debt: 80000, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Unverified Income Letter", "TXT_NOTE", "UPLOADED", 0.55, 14, [{ key: "monthly_income", value: 95000, unit: "INR", raw_text: "Stated income ₹95,000", fact_type: "UNVERIFIED_CLAIM", confidence: 0.55 }]],
      ["CREDIT", "Credit Summary JSON", "JSON_REPORT", "PARSED", 0.9, 12, [{ key: "credit_score", value: 770, unit: "POINTS", raw_text: "Score 770", fact_type: "OBSERVED", confidence: 0.9 }, { key: "existing_debt", value: 80000, unit: "INR", raw_text: "Debt ₹80,000", fact_type: "OBSERVED", confidence: 0.9 }]],
      ["IDENTITY", "Voter ID Record", "JSON_REPORT", "VALIDATED", 0.89, 20, [{ key: "identity_verified", value: true, unit: null, raw_text: "ID valid", fact_type: "OBSERVED", confidence: 0.89 }]],
      ["EMPLOYMENT", "Offer Letter Copy", "PDF_DOCUMENT", "PARSED", 0.72, 18, [{ key: "employment_duration_months", value: 36, unit: "MONTHS", raw_text: "36 months", fact_type: "OBSERVED", confidence: 0.72 }]],
    ],
    outcome: { actual_outcome: "FAILURE", repayment_status: "DEFAULTED", financial_loss: 420000, feedback_notes: "Post-disbursement audit revealed inaccurate source income letter." },
  },
  {
    code: "DEMO-2026-005", name: "Meera Nair", req: 300000, inc: 45000, emp: "SALARIED", dur: 24, score: 560, debt: 150000, rep: "LATE",
    ev: [
      ["FINANCIAL", "Bank Payroll Statement", "CSV_STATEMENT", "INDEPENDENTLY_VERIFIED", 0.94, 10, [{ key: "monthly_income", value: 45000, unit: "INR", raw_text: "Salary ₹45,000", fact_type: "OBSERVED", confidence: 0.94 }]],
      ["CREDIT", "CIBIL Credit Bureau Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.96, 8, [{ key: "credit_score", value: 560, unit: "POINTS", raw_text: "Score 560", fact_type: "OBSERVED", confidence: 0.96 }, { key: "existing_debt", value: 150000, unit: "INR", raw_text: "Debt ₹1,50,000", fact_type: "OBSERVED", confidence: 0.95 }, { key: "repayment_status", value: "LATE", unit: null, raw_text: "30+ DPD", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["IDENTITY", "Aadhaar KYC Token", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 16, [{ key: "identity_verified", value: true, unit: null, raw_text: "Verified", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["EMPLOYMENT", "HR Confirmation", "PDF_DOCUMENT", "VALIDATED", 0.9, 14, [{ key: "employment_duration_months", value: 24, unit: "MONTHS", raw_text: "24 months", fact_type: "OBSERVED", confidence: 0.9 }]],
    ],
    outcome: { actual_outcome: "FAILURE", repayment_status: "DELINQUENT", financial_loss: 0, feedback_notes: "External monitoring confirmed subsequent delinquency." },
  },
  {
    code: "DEMO-2026-006", name: "Arjun Verma", req: 1800000, inc: 55000, emp: "SALARIED", dur: 60, score: 790, debt: 350000, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Audited Payroll Slip", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.96, 9, [{ key: "monthly_income", value: 55000, unit: "INR", raw_text: "Salary ₹55,000", fact_type: "OBSERVED", confidence: 0.96 }]],
      ["CREDIT", "Bureau Trade-Line Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.97, 7, [{ key: "credit_score", value: 790, unit: "POINTS", raw_text: "Score 790", fact_type: "OBSERVED", confidence: 0.97 }, { key: "existing_debt", value: 350000, unit: "INR", raw_text: "Debt ₹3,50,000", fact_type: "OBSERVED", confidence: 0.96 }]],
      ["IDENTITY", "National KYC Record", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 11, [{ key: "identity_verified", value: true, unit: null, raw_text: "Verified", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["EMPLOYMENT", "Employer Tenure Certificate", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.94, 11, [{ key: "employment_duration_months", value: 60, unit: "MONTHS", raw_text: "60 months", fact_type: "OBSERVED", confidence: 0.94 }]],
    ],
    outcome: { actual_outcome: "FAILURE", repayment_status: "DELINQUENT", financial_loss: 0, feedback_notes: "High DTI stress confirmed." },
  },
  {
    code: "DEMO-2026-007", name: "Priya Kulkarni", req: 400000, inc: 72000, emp: "SALARIED", dur: 18, score: 760, debt: 60000, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Recent Bank Statement", "CSV_STATEMENT", "VALIDATED", 0.93, 10, [{ key: "monthly_income", value: 72000, unit: "INR", raw_text: "Salary ₹72,000", fact_type: "OBSERVED", confidence: 0.93 }]],
      ["CREDIT", "Credit Report", "JSON_REPORT", "VALIDATED", 0.94, 15, [{ key: "credit_score", value: 760, unit: "POINTS", raw_text: "Score 760", fact_type: "OBSERVED", confidence: 0.94 }, { key: "existing_debt", value: 60000, unit: "INR", raw_text: "Debt ₹60,000", fact_type: "OBSERVED", confidence: 0.94 }]],
      ["IDENTITY", "PAN Card Verification", "JSON_REPORT", "VALIDATED", 0.93, 22, [{ key: "identity_verified", value: true, unit: null, raw_text: "Verified", fact_type: "OBSERVED", confidence: 0.93 }]],
      ["EMPLOYMENT", "2024 Employment Letter (Outdated)", "PDF_DOCUMENT", "PARSED", 0.87, 420, [{ key: "employment_duration_months", value: 18, unit: "MONTHS", raw_text: "Dated 420 days ago", fact_type: "OBSERVED", confidence: 0.87 }]],
    ],
    outcome: null,
  },
  {
    code: "DEMO-2026-008", name: "Siddharth Rao", req: 550000, inc: 78000, emp: "SALARIED", dur: 32, score: 735, debt: 0, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Salary Statement", "CSV_STATEMENT", "VALIDATED", 0.92, 12, [{ key: "monthly_income", value: 78000, unit: "INR", raw_text: "Salary ₹78,000", fact_type: "OBSERVED", confidence: 0.92 }]],
      ["CREDIT", "Credit Bureau Active Trade-Line", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.96, 9, [{ key: "credit_score", value: 735, unit: "POINTS", raw_text: "Score 735", fact_type: "OBSERVED", confidence: 0.96 }, { key: "existing_debt", value: 240000, unit: "INR", raw_text: "Active Personal Loan ₹2,40,000", fact_type: "OBSERVED", confidence: 0.96 }]],
      ["IDENTITY", "Driving License KYC", "JSON_REPORT", "VALIDATED", 0.91, 20, [{ key: "identity_verified", value: true, unit: null, raw_text: "Matched", fact_type: "OBSERVED", confidence: 0.91 }]],
      ["EMPLOYMENT", "HR Letter", "PDF_DOCUMENT", "VALIDATED", 0.9, 14, [{ key: "employment_duration_months", value: 32, unit: "MONTHS", raw_text: "32 months", fact_type: "OBSERVED", confidence: 0.9 }]],
    ],
    outcome: null,
  },
  {
    code: "DEMO-2026-009", name: "Neha Kapoor", req: 320000, inc: 92000, emp: "SALARIED", dur: 54, score: 815, debt: 30000, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Employer Payroll PDF", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.95, 10, [{ key: "monthly_income", value: 92000, unit: "INR", raw_text: "Salary ₹92,000", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["FINANCIAL", "ICICI Bank Statement", "XLSX_LEDGER", "INDEPENDENTLY_VERIFIED", 0.95, 8, [{ key: "monthly_income", value: 92000, unit: "INR", raw_text: "Credit ₹92,000", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["CREDIT", "CIBIL Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.98, 7, [{ key: "credit_score", value: 815, unit: "POINTS", raw_text: "Score 815", fact_type: "OBSERVED", confidence: 0.98 }, { key: "existing_debt", value: 30000, unit: "INR", raw_text: "Debt ₹30,000", fact_type: "OBSERVED", confidence: 0.97 }]],
      ["IDENTITY", "Passport KYC", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.96, 15, [{ key: "identity_verified", value: true, unit: null, raw_text: "Matched", fact_type: "OBSERVED", confidence: 0.96 }]],
      ["EMPLOYMENT", "Employment Certificate", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.93, 12, [{ key: "employment_duration_months", value: 54, unit: "MONTHS", raw_text: "54 months", fact_type: "OBSERVED", confidence: 0.93 }]],
    ],
    outcome: { actual_outcome: "SUCCESS", repayment_status: "PAID_ON_TIME", financial_loss: 0, feedback_notes: "Full repayment completed with zero delinquencies." },
  },
  {
    code: "DEMO-2026-010", name: "Rohan Chatterjee", req: 480000, inc: 80000, emp: "SALARIED", dur: 38, score: 785, debt: 40000, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Payroll Slip", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.94, 12, [{ key: "monthly_income", value: 80000, unit: "INR", raw_text: "Salary ₹80,000", fact_type: "OBSERVED", confidence: 0.94 }]],
      ["CREDIT", "Credit Bureau Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.96, 10, [{ key: "credit_score", value: 785, unit: "POINTS", raw_text: "Score 785", fact_type: "OBSERVED", confidence: 0.96 }, { key: "existing_debt", value: 40000, unit: "INR", raw_text: "Debt ₹40,000", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["IDENTITY", "National ID KYC", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 14, [{ key: "identity_verified", value: true, unit: null, raw_text: "Verified", fact_type: "OBSERVED", confidence: 0.95 }]],
      ["EMPLOYMENT", "HR Verification", "PDF_DOCUMENT", "VALIDATED", 0.91, 18, [{ key: "employment_duration_months", value: 38, unit: "MONTHS", raw_text: "38 months", fact_type: "OBSERVED", confidence: 0.91 }]],
    ],
    outcome: { actual_outcome: "FAILURE", repayment_status: "DEFAULTED", financial_loss: 190000, feedback_notes: "Borrower experienced unexpected industry layoff 4 months after loan origination." },
  },
  {
    code: "DEMO-2026-011", name: "Divya Menon", req: 250000, inc: 68000, emp: "SALARIED", dur: 30, score: 765, debt: 20000, rep: "SUCCESSFUL",
    ev: [
      ["FINANCIAL", "Bank Statement", "CSV_STATEMENT", "INDEPENDENTLY_VERIFIED", 0.94, 9, [{ key: "monthly_income", value: 68000, unit: "INR", raw_text: "Salary ₹68,000", fact_type: "OBSERVED", confidence: 0.94 }]],
      ["CREDIT", "CIBIL Summary", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 8, [{ key: "credit_score", value: 765, unit: "POINTS", raw_text: "Score 765", fact_type: "OBSERVED", confidence: 0.95 }, { key: "existing_debt", value: 20000, unit: "INR", raw_text: "Debt ₹20,000", fact_type: "OBSERVED", confidence: 0.94 }]],
      ["IDENTITY", "PAN KYC", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.94, 15, [{ key: "identity_verified", value: true, unit: null, raw_text: "Matched", fact_type: "OBSERVED", confidence: 0.94 }]],
      ["EMPLOYMENT", "Employment Letter", "PDF_DOCUMENT", "VALIDATED", 0.9, 14, [{ key: "employment_duration_months", value: 30, unit: "MONTHS", raw_text: "30 months", fact_type: "OBSERVED", confidence: 0.9 }]],
    ],
    outcome: { actual_outcome: "SUCCESS", repayment_status: "PAID_ON_TIME", financial_loss: 0, feedback_notes: "All scheduled EMIs paid on time." },
  },
];

export default async (req: Request, _context: Context) => {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();

  if (path === "/health") {
    return jsonRes({ status: "healthy", service: "TrustChain AI", version: "1.0.0", demo_mode: true, llm_enabled: false, runtime: "netlify-functions" });
  }

  const state = await loadState();

  // DEMO ENDPOINTS
  if (path === "/api/demo/load" && method === "POST") {
    const runDec = url.searchParams.get("run_decisions") !== "false";
    let createdApps = 0, decGen = 0, outRec = 0;
    for (const c of DEMO_CASES) {
      if (state.applications.some((a) => a.application_code === c.code)) continue;
      const appObj = {
        id: randomUUID(),
        application_code: c.code,
        applicant_name: c.name,
        requested_amount: c.req,
        monthly_income: c.inc,
        employment_type: c.emp,
        employment_duration_months: c.dur,
        credit_score: c.score,
        existing_debt: c.debt,
        previous_repayment_status: c.rep,
        application_date: daysAgoIso(3),
        status: "DRAFT",
        is_demo: true,
        demo_scenario: c.code,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      state.applications.push(appObj);
      ensureApplicantFormEvidence(state, appObj);
      for (const [cat, srcName, srcType, verif, extConf, ageDays, facts] of c.ev as any[]) {
        const docIso = daysAgoIso(ageDays);
        const rel = calculateReliability(srcType, verif, extConf, facts, docIso);
        state.evidence.push({
          id: randomUUID(),
          application_id: appObj.id,
          category: cat,
          source_name: srcName,
          source_type: srcType,
          file_name: `${srcName.toLowerCase().replace(/\s+/g, "_")}.json`,
          file_size: 2048,
          file_hash_sha256: sha256Text(`${c.code}:${srcName}`),
          mime_type: "application/json",
          verification_status: verif,
          fact_type: verif === "UPLOADED" ? "UNVERIFIED_CLAIM" : "OBSERVED",
          reliability_score: rel.score,
          extraction_confidence: extConf,
          reliability_breakdown_json: rel.breakdown,
          extracted_facts_json: facts,
          original_value_summary: facts.map((f: any) => f.raw_text).join("; "),
          normalized_value_summary: facts.map((f: any) => `${f.key}=${f.value}`).join("; "),
          document_date: docIso,
          upload_timestamp: daysAgoIso(2),
          metadata_json: { parse_status: "PARSED" },
          is_demo: true,
        });
      }
      createdApps++;
      if (runDec) {
        const dec = runDecisionPipeline(state, appObj);
        decGen++;
        if (c.outcome) {
          submitOutcome(state, dec, c.outcome);
          outRec++;
        }
      }
    }
    await saveState(state);
    return jsonRes({ applications_created: createdApps, decisions_generated: decGen, outcomes_recorded: outRec, message: `Loaded ${createdApps} demo scenarios (${decGen} decisions, ${outRec} historical outcomes).` });
  }

  if (path === "/api/demo/run-all" && method === "POST") {
    const pending = state.applications.filter((a) => a.is_demo && a.status !== "DECIDED");
    pending.forEach((a) => runDecisionPipeline(state, a));
    await saveState(state);
    return jsonRes({ decisions_generated: pending.length, message: `Evaluated ${pending.length} pending demo applications.` });
  }

  if (path === "/api/demo/clear" && method === "DELETE") {
    const demoAppIds = new Set(state.applications.filter((a) => a.is_demo).map((a) => a.id));
    const demoDecIds = new Set(state.decisions.filter((d) => demoAppIds.has(d.application_id)).map((d) => d.id));
    state.errors = state.errors.filter((e) => !demoDecIds.has(e.decision_id));
    state.feedback_events = state.feedback_events.filter((f) => !demoDecIds.has(f.decision_id));
    state.outcomes = state.outcomes.filter((o) => !demoDecIds.has(o.decision_id));
    state.audits = state.audits.filter((a) => !demoAppIds.has(a.application_id));
    state.conflicts = state.conflicts.filter((c) => !demoAppIds.has(c.application_id));
    state.decisions = state.decisions.filter((d) => !demoAppIds.has(d.application_id));
    state.evidence = state.evidence.filter((e) => !demoAppIds.has(e.application_id));
    state.applications = state.applications.filter((a) => !demoAppIds.has(a.id));
    if (!state.outcomes.length) state.calibrations = [];
    await saveState(state);
    return jsonRes({ deleted_applications: demoAppIds.size, message: `Cleared ${demoAppIds.size} demo application(s); user records untouched.` });
  }

  // APPLICATIONS
  if (path === "/api/applications" && method === "POST") {
    const body = await req.json();
    const appCode = body.application_code || `APP-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 6).toUpperCase()}`;
    if (state.applications.some((a) => a.application_code === appCode)) return jsonRes({ detail: `Application code '${appCode}' already exists.` }, 409);
    const app = {
      id: randomUUID(),
      application_code: appCode,
      applicant_name: String(body.applicant_name || "").trim(),
      requested_amount: Number(body.requested_amount),
      monthly_income: Number(body.monthly_income || 0),
      employment_type: body.employment_type || "SALARIED",
      employment_duration_months: Number(body.employment_duration_months || 0),
      credit_score: Number(body.credit_score),
      existing_debt: Number(body.existing_debt || 0),
      previous_repayment_status: body.previous_repayment_status || "NONE",
      application_date: body.application_date || new Date().toISOString(),
      status: "DRAFT",
      is_demo: false,
      demo_scenario: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    state.applications.push(app);
    ensureApplicantFormEvidence(state, app);
    await saveState(state);
    return jsonRes({ ...app, evidence_count: 0 }, 201);
  }

  if (path === "/api/applications" && method === "GET") {
    return jsonRes([...state.applications].reverse());
  }

  const appSingleMatch = path.match(/^\/api\/applications\/([^/]+)$/);
  if (appSingleMatch && method === "GET") {
    const a = state.applications.find((x) => x.id === appSingleMatch[1]);
    return a ? jsonRes(a) : jsonRes({ detail: "Application not found." }, 404);
  }

  const appEvMatch = path.match(/^\/api\/applications\/([^/]+)\/evidence$/);
  if (appEvMatch && method === "GET") {
    return jsonRes(state.evidence.filter((e) => e.application_id === appEvMatch[1]));
  }

  // EVIDENCE & CONFLICTS
  if (path === "/api/evidence/upload" && method === "POST") {
    const fd = await req.formData();
    const appId = String(fd.get("application_id") || "");
    const category = String(fd.get("category") || "SUPPORTING");
    const sourceName = String(fd.get("source_name") || "");
    const file = fd.get("file") as File | null;
    const app = state.applications.find((a) => a.id === appId);
    if (!app) return jsonRes({ detail: "Application not found." }, 404);
    if (!file) return jsonRes({ detail: "No file uploaded." }, 400);
    const ext = file.name.includes(".") ? `.${file.name.split(".").pop()!.toLowerCase()}` : "";
    if (![".pdf", ".csv", ".xlsx", ".txt", ".json"].includes(ext)) {
      return jsonRes({ detail: `Unsupported file format '${ext}'.` }, 400);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const parsed = parseUploadedDocument(file.name, bytes);
    const srcTypeMap: Record<string, string> = { ".pdf": "PDF_DOCUMENT", ".csv": "CSV_STATEMENT", ".xlsx": "XLSX_LEDGER", ".json": "JSON_REPORT", ".txt": "TXT_NOTE" };
    const sourceType = srcTypeMap[ext] || "TXT_NOTE";
    const verifStatus = parsed.parse_error ? "UPLOADED" : "PARSED";
    const rel = calculateReliability(sourceType, verifStatus, parsed.extraction_confidence, parsed.facts, parsed.document_date, parsed.parse_error);
    const item = {
      id: randomUUID(),
      application_id: appId,
      category,
      source_name: sourceName.trim() || file.name,
      source_type: sourceType,
      file_name: file.name,
      file_size: bytes.length,
      file_hash_sha256: sha256Bytes(bytes),
      mime_type: file.type,
      verification_status: verifStatus,
      fact_type: parsed.parse_error ? "UNVERIFIED_CLAIM" : "OBSERVED",
      reliability_score: rel.score,
      extraction_confidence: parsed.extraction_confidence,
      reliability_breakdown_json: rel.breakdown,
      extracted_facts_json: parsed.facts,
      original_value_summary: parsed.original_value_summary,
      normalized_value_summary: parsed.normalized_value_summary,
      document_date: parsed.document_date,
      upload_timestamp: new Date().toISOString(),
      metadata_json: parsed.metadata,
      is_demo: Boolean(app.is_demo),
    };
    state.evidence.push(item);
    await saveState(state);
    return jsonRes(item, 201);
  }

  if (path === "/api/evidence" && method === "GET") {
    let items = [...state.evidence].reverse();
    if (url.searchParams.get("include_form_claims") !== "true") items = items.filter((e) => e.source_type !== "APPLICANT_FORM");
    const cat = url.searchParams.get("category");
    const vs = url.searchParams.get("verification_status");
    if (cat) items = items.filter((e) => e.category === cat);
    if (vs) items = items.filter((e) => e.verification_status === vs);
    return jsonRes(items);
  }

  const evVerifyMatch = path.match(/^\/api\/evidence\/([^/]+)\/verify$/);
  if (evVerifyMatch && method === "PATCH") {
    const item = state.evidence.find((e) => e.id === evVerifyMatch[1]);
    if (!item) return jsonRes({ detail: "Evidence not found." }, 404);
    const body = await req.json();
    item.verification_status = body.verification_status;
    if (body.verification_status === "INDEPENDENTLY_VERIFIED") item.fact_type = "OBSERVED";
    const rel = calculateReliability(item.source_type, item.verification_status, item.extraction_confidence, item.extracted_facts_json, item.document_date);
    item.reliability_score = rel.score;
    item.reliability_breakdown_json = rel.breakdown;
    await saveState(state);
    return jsonRes(item);
  }

  if (path === "/api/conflicts" && method === "GET") {
    return jsonRes([...state.conflicts].reverse());
  }

  const confPatchMatch = path.match(/^\/api\/conflicts\/([^/]+)$/);
  if (confPatchMatch && method === "PATCH") {
    const c = state.conflicts.find((x) => x.id === confPatchMatch[1]);
    if (!c) return jsonRes({ detail: "Conflict not found." }, 404);
    const body = await req.json();
    c.resolution_status = body.resolution_status;
    await saveState(state);
    return jsonRes(c);
  }

  // DECISIONS
  if (path === "/api/decisions/analyze" && method === "POST") {
    const body = await req.json();
    const app = state.applications.find((a) => a.id === body.application_id);
    if (!app) return jsonRes({ detail: "Application not found." }, 404);
    const dec = runDecisionPipeline(state, app);
    await saveState(state);
    return jsonRes(enrichDecision(state, dec), 201);
  }

  if (path === "/api/decisions" && method === "GET") {
    let list = [...state.decisions].reverse().map((d) => enrichDecision(state, d));
    const resFilter = url.searchParams.get("result");
    const hasConfs = url.searchParams.get("has_conflicts");
    const hasMiss = url.searchParams.get("has_missing_info");
    const search = url.searchParams.get("search")?.toLowerCase();
    if (resFilter) list = list.filter((d) => d.result === resFilter);
    if (hasConfs === "true") list = list.filter((d) => d.conflicts_count > 0);
    if (hasMiss === "true") list = list.filter((d) => (d.missing_information_json || []).length > 0);
    if (search) list = list.filter((d) => (d.applicant_name || "").toLowerCase().includes(search) || (d.application_code || "").toLowerCase().includes(search));
    return jsonRes(list);
  }

  const decGraphMatch = path.match(/^\/api\/decisions\/([^/]+)\/graph$/);
  if (decGraphMatch && method === "GET") {
    const dec = state.decisions.find((d) => d.id === decGraphMatch[1]);
    if (!dec) return jsonRes({ detail: "Decision not found." }, 404);
    const app = state.applications.find((a) => a.id === dec.application_id);
    const evs = state.evidence.filter((e) => e.application_id === dec.application_id);
    const confs = state.conflicts.filter((c) => c.decision_id === dec.id);
    const outs = state.outcomes.filter((o) => o.decision_id === dec.id);

    const nodes: any[] = [];
    const edges: any[] = [];
    const apN = `applicant:${app.id}`;
    const appN = `application:${app.id}`;
    const decN = `decision:${dec.id}`;
    nodes.push({ id: apN, type: "Applicant", position: { x: 40, y: 240 }, data: { nodeType: "Applicant", label: app.applicant_name, subtitle: `Credit ${app.credit_score} | Income ₹${app.monthly_income}` } });
    nodes.push({ id: appN, type: "Application", position: { x: 290, y: 240 }, data: { nodeType: "Application", label: app.application_code, subtitle: `Requested ₹${app.requested_amount}` } });
    edges.push({ id: `${apN}->${appN}`, source: apN, target: appN, type: "smoothstep", label: "SUBMITTED", data: { edgeType: "PROVIDED_BY", highlight: "normal" } });

    let evY = 40, factY = 40;
    for (const ev of evs) {
      const sN = `source:${ev.id}`;
      const eN = `evidence:${ev.id}`;
      nodes.push({ id: sN, type: "Source", position: { x: 560, y: evY }, data: { nodeType: "Source", label: ev.source_name, subtitle: ev.source_type, sha256: ev.file_hash_sha256 } });
      nodes.push({ id: eN, type: "Evidence", position: { x: 830, y: evY }, data: { nodeType: "Evidence", label: `${ev.category} (${ev.verification_status})`, subtitle: `Reliability ${(ev.reliability_score * 100).toFixed(0)}%`, file_hash_sha256: ev.file_hash_sha256, summary: ev.normalized_value_summary } });
      edges.push({ id: `${appN}->${eN}`, source: appN, target: eN, type: "smoothstep", label: "ATTACHED_EVIDENCE", data: { edgeType: "DERIVED_FROM", highlight: "normal" } });
      edges.push({ id: `${eN}->${sN}`, source: eN, target: sN, type: "smoothstep", label: "PROVIDED_BY", data: { edgeType: "PROVIDED_BY", highlight: "normal" } });
      for (const [idx, f] of (ev.extracted_facts_json || []).slice(0, 3).entries()) {
        const fN = `fact:${ev.id}:${idx}`;
        nodes.push({ id: fN, type: "ExtractedFact", position: { x: 1110, y: factY }, data: { nodeType: "ExtractedFact", label: `${f.key}: ${f.value}`, subtitle: f.fact_type, raw_text: f.raw_text, source_name: ev.source_name } });
        edges.push({ id: `${fN}->${eN}`, source: fN, target: eN, type: "smoothstep", label: "DERIVED_FROM", data: { edgeType: "DERIVED_FROM", highlight: "normal" } });
        edges.push({ id: `${fN}->${decN}`, source: fN, target: decN, type: "smoothstep", label: "SUPPORTS", data: { edgeType: "SUPPORTS", highlight: ev.reliability_score >= 0.6 ? "supporting" : "normal" } });
        factY += 105;
      }
      evY = Math.max(evY + 130, factY);
    }

    let cpY = 40;
    for (const c of confs) {
      const cN = `conflict:${c.id}`;
      nodes.push({ id: cN, type: "Conflict", position: { x: 1390, y: cpY }, data: { nodeType: "Conflict", label: c.title, subtitle: `${c.severity} | ${c.conflict_category}`, explanation: c.explanation } });
      for (const eid of c.evidence_ids_json || []) {
        edges.push({ id: `ev:${eid}->${cN}`, source: `evidence:${eid}`, target: cN, type: "smoothstep", label: "CONTRADICTS", data: { edgeType: "CONTRADICTS", highlight: "conflict" } });
      }
      edges.push({ id: `${cN}->${decN}`, source: cN, target: decN, type: "smoothstep", label: `AFFECTED (${c.severity})`, data: { edgeType: "AFFECTED", highlight: "conflict" } });
      cpY += 130;
    }

    for (const p of dec.policy_evaluations_json || []) {
      const pN = `policy:${p.policy_code}`;
      nodes.push({ id: pN, type: "Policy", position: { x: 1390, y: cpY }, data: { nodeType: "Policy", label: `${p.policy_code}: ${p.name}`, subtitle: `${p.result} (${p.severity})`, explanation: p.explanation } });
      edges.push({ id: `${appN}->${pN}`, source: appN, target: pN, type: "smoothstep", label: "EVALUATED_BY", data: { edgeType: "EVALUATED_BY", highlight: p.result === "FAIL" ? "conflict" : "supporting" } });
      edges.push({ id: `${pN}->${decN}`, source: pN, target: decN, type: "smoothstep", label: p.result, data: { edgeType: "RESULTED_IN", highlight: p.result === "FAIL" ? "conflict" : "supporting" } });
      cpY += 115;
    }

    const midY = Math.max(220, Math.floor(cpY / 2));
    nodes.push({ id: decN, type: "Decision", position: { x: 1690, y: midY }, data: { nodeType: "Decision", label: `Decision: ${dec.result}`, subtitle: `Confidence ${dec.confidence_score.toFixed(1)}% (${dec.confidence_level})`, explanation: dec.explanation } });

    let outY = midY - 40;
    for (const o of outs) {
      const oN = `outcome:${o.id}`;
      nodes.push({ id: oN, type: "Outcome", position: { x: 1970, y: outY }, data: { nodeType: "Outcome", label: `Outcome: ${o.actual_outcome}`, subtitle: `Repayment: ${o.repayment_status} | Correct: ${o.prediction_correct}` } });
      edges.push({ id: `${decN}->${oN}`, source: decN, target: oN, type: "smoothstep", label: "OBSERVED_OUTCOME", data: { edgeType: "RESULTED_IN", highlight: o.prediction_correct ? "supporting" : "conflict" } });
      outY += 130;
    }

    return jsonRes({
      decision_id: dec.id,
      application_code: app.application_code,
      nodes,
      edges,
      stats: { total_nodes: nodes.length, total_edges: edges.length, node_types: Array.from(new Set(nodes.map((n) => n.type))), edge_types: Array.from(new Set(edges.map((e) => e.data.edgeType))) },
    });
  }

  const decConfsMatch = path.match(/^\/api\/decisions\/([^/]+)\/conflicts$/);
  if (decConfsMatch && method === "GET") return jsonRes(state.conflicts.filter((c) => c.decision_id === decConfsMatch[1]));

  const decOutMatch = path.match(/^\/api\/decisions\/([^/]+)\/outcome$/);
  if (decOutMatch && method === "GET") return jsonRes(state.outcomes.filter((o) => o.decision_id === decOutMatch[1]));

  const decAudMatch = path.match(/^\/api\/decisions\/([^/]+)\/audit$/);
  if (decAudMatch && method === "GET") {
    const recs = state.audits.filter((a) => a.decision_id === decAudMatch[1]);
    return recs.length ? jsonRes(recs[recs.length - 1]) : jsonRes({ detail: "Audit not found." }, 404);
  }

  const decSingleMatch = path.match(/^\/api\/decisions\/([^/]+)$/);
  if (decSingleMatch && method === "GET") {
    const d = state.decisions.find((x) => x.id === decSingleMatch[1]);
    return d ? jsonRes(enrichDecision(state, d)) : jsonRes({ detail: "Decision not found." }, 404);
  }

  // AUDIT
  if (path === "/api/audit" && method === "GET") return jsonRes([...state.audits].reverse());

  const audVerifyMatch = path.match(/^\/api\/audit\/verify\/([^/]+)$/);
  if (audVerifyMatch && method === "POST") {
    const rec = state.audits.find((a) => a.id === audVerifyMatch[1]);
    if (!rec) return jsonRes({ detail: "Audit not found." }, 404);
    const recomputed = computeAuditHash(rec.payload_json, rec.previous_hash);
    const pred = rec.sequence_number === 1 ? null : state.audits.find((a) => a.sequence_number === rec.sequence_number - 1);
    const expPrev = rec.sequence_number === 1 ? "GENESIS" : pred?.record_hash || "MISSING";
    const hashOk = recomputed === rec.record_hash;
    const linkOk = rec.previous_hash === expPrev;
    return jsonRes({
      audit_id: rec.id,
      decision_id: rec.decision_id,
      record_hash_valid: hashOk,
      chain_link_valid: linkOk,
      overall_valid: hashOk && linkOk,
      sequence_number: rec.sequence_number,
      stored_hash: rec.record_hash,
      recomputed_hash: recomputed,
      previous_hash: rec.previous_hash,
      expected_previous_hash: expPrev,
      verification_timestamp: new Date().toISOString(),
      limitations_note: "Hash chaining detects post-hoc database row modifications, but requires external WORM anchoring to prevent full-chain rewrites by an attacker with database admin privileges.",
      details: hashOk && linkOk ? `Audit record #${rec.sequence_number} SHA-256 digest and predecessor link verified intact.` : "Hash verification mismatch detected.",
    });
  }

  const audExpMatch = path.match(/^\/api\/audit\/([^/]+)\/export$/);
  if (audExpMatch && method === "GET") {
    const rec = state.audits.find((a) => a.id === audExpMatch[1]);
    if (!rec) return jsonRes({ detail: "Audit not found." }, 404);
    return new Response(JSON.stringify({ audit_id: rec.id, sequence_number: rec.sequence_number, event_type: rec.event_type, previous_hash: rec.previous_hash, record_hash: rec.record_hash, created_at: rec.created_at, payload: rec.payload_json }, null, 2), {
      status: 200,
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="trustchain-audit-${rec.id.slice(0, 8)}.json"` },
    });
  }

  const audRepMatch = path.match(/^\/api\/audit\/([^/]+)\/report$/);
  if (audRepMatch && method === "GET") {
    const rec = state.audits.find((a) => a.id === audRepMatch[1]);
    if (!rec) return jsonRes({ detail: "Audit not found." }, 404);
    const p = rec.payload_json || {};
    const md = `# TrustChain AI Audit Report\n\n- **Audit ID:** \`${rec.id}\`\n- **Decision:** ${p.decision?.result}\n- **Confidence:** ${p.confidence?.score}% (${p.confidence?.level})\n- **SHA-256:** \`${rec.record_hash}\`\n\n## Explanation\n${p.decision?.explanation}\n`;
    return new Response(md, { status: 200, headers: { "Content-Type": "text/markdown", "Content-Disposition": `attachment; filename="trustchain-report-${rec.id.slice(0, 8)}.md"` } });
  }

  // FEEDBACK, ERRORS, CALIBRATION
  if (path === "/api/feedback" && method === "POST") {
    const body = await req.json();
    const dec = state.decisions.find((d) => d.id === body.decision_id);
    if (!dec) return jsonRes({ detail: "Decision not found." }, 404);
    const res = submitOutcome(state, dec, body);
    await saveState(state);
    return jsonRes(res, 201);
  }

  if (path === "/api/feedback" && method === "GET") {
    const appMap = new Map(state.applications.map((a) => [a.id, a]));
    const decMap = new Map(state.decisions.map((d) => [d.id, d]));
    return jsonRes([...state.outcomes].reverse().map((o) => {
      const d = decMap.get(o.decision_id);
      const a = d ? appMap.get(d.application_id) : null;
      return { ...o, predicted_result: d?.result ?? null, predicted_confidence: d?.confidence_score ?? null, applicant_name: a?.applicant_name ?? null, application_code: a?.application_code ?? null };
    }));
  }

  if (path === "/api/errors" && method === "GET") {
    const appMap = new Map(state.applications.map((a) => [a.id, a]));
    const decMap = new Map(state.decisions.map((d) => [d.id, d]));
    let list = [...state.errors].reverse().map((e) => {
      const d = decMap.get(e.decision_id);
      const a = d ? appMap.get(d.application_id) : null;
      return { ...e, applicant_name: a?.applicant_name ?? null, application_code: a?.application_code ?? null };
    });
    const cat = url.searchParams.get("error_category");
    const sev = url.searchParams.get("severity");
    if (cat) list = list.filter((e) => e.error_category === cat);
    if (sev) list = list.filter((e) => e.severity === sev);
    return jsonRes(list);
  }

  if (path === "/api/calibration" && method === "GET") return jsonRes([...state.calibrations].reverse());

  // ANALYTICS
  if (path === "/api/analytics/overview" && method === "GET") {
    const total = state.decisions.length;
    const approved = state.decisions.filter((d) => d.result === "APPROVE").length;
    const rejected = state.decisions.filter((d) => d.result === "REJECT").length;
    const review = state.decisions.filter((d) => d.result === "NEEDS_REVIEW").length;
    const avgConf = total ? Number((state.decisions.reduce((a, d) => a + d.confidence_score, 0) / total).toFixed(2)) : 0;
    const matured = state.outcomes.filter((o) => o.eligible_for_learning && o.prediction_correct !== null);
    const acc = matured.length ? Number(((matured.filter((o) => o.prediction_correct).length / matured.length) * 100).toFixed(2)) : null;
    const activeCal = state.calibrations.find((c) => c.status === "ACTIVE");
    const appMap = new Map(state.applications.map((a) => [a.id, a]));
    const trendMap: Record<string, any> = {};
    for (const d of state.decisions) {
      const day = (d.created_at || "").slice(0, 10);
      trendMap[day] = trendMap[day] || { date: day, APPROVE: 0, REJECT: 0, NEEDS_REVIEW: 0, total: 0 };
      trendMap[day][d.result]++;
      trendMap[day].total++;
    }
    const outMap: Record<string, number> = {};
    state.outcomes.forEach((o) => { outMap[o.actual_outcome] = (outMap[o.actual_outcome] || 0) + 1; });

    return jsonRes({
      kpis: {
        total_decisions: total,
        approved_decisions: approved,
        rejected_decisions: rejected,
        needs_review_decisions: review,
        evidence_conflicts_detected: state.conflicts.length,
        missing_information_alerts: state.decisions.reduce((a, d) => a + (d.missing_information_json || []).length, 0),
        average_confidence: avgConf,
        prediction_accuracy: acc,
        matured_outcomes_count: matured.length,
        pending_outcome_feedback: Math.max(0, total - new Set(state.outcomes.map((o) => o.decision_id)).size),
        total_evidence_items: state.evidence.length,
      },
      calibration_status: activeCal ? activeCal.status : "INSUFFICIENT_DATA",
      confidence_distribution: [
        { range: "0-40%", count: state.decisions.filter((d) => d.confidence_score < 40).length },
        { range: "40-60%", count: state.decisions.filter((d) => d.confidence_score >= 40 && d.confidence_score < 60).length },
        { range: "60-80%", count: state.decisions.filter((d) => d.confidence_score >= 60 && d.confidence_score < 80).length },
        { range: "80-100%", count: state.decisions.filter((d) => d.confidence_score >= 80).length },
      ],
      decision_trends: Object.values(trendMap),
      outcome_breakdown: Object.entries(outMap).map(([outcome, count]) => ({ outcome, count })),
      recent_decisions: [...state.decisions].reverse().slice(0, 6).map((d) => {
        const a = appMap.get(d.application_id);
        return { id: d.id, application_id: d.application_id, application_code: a?.application_code || "", applicant_name: a?.applicant_name || "", requested_amount: a?.requested_amount || 0, result: d.result, confidence_score: d.confidence_score, confidence_level: d.confidence_level, is_demo: d.is_demo, created_at: d.created_at };
      }),
      recent_audit_events: [...state.audits].reverse().slice(0, 8).map((a) => ({ audit_id: a.id, decision_id: a.decision_id, sequence_number: a.sequence_number, event_type: a.event_type, record_hash: a.record_hash, created_at: a.created_at })),
    });
  }

  if (path === "/api/analytics/performance" && method === "GET") {
    let filtered = [...state.decisions];
    const dt = url.searchParams.get("decision_type");
    if (dt) filtered = filtered.filter((d) => d.result === dt);
    const fIds = new Set(filtered.map((d) => d.id));
    const fAppIds = new Set(filtered.map((d) => d.application_id));
    const relEv = state.evidence.filter((e) => e.source_type !== "APPLICANT_FORM" && fAppIds.has(e.application_id));
    const relConfs = state.conflicts.filter((c) => fIds.has(c.decision_id));
    const latestCal = state.calibrations[state.calibrations.length - 1];
    return jsonRes({
      filtered_count: filtered.length,
      decision_distribution: ["APPROVE", "REJECT", "NEEDS_REVIEW"].map((r) => ({ name: r, value: filtered.filter((d) => d.result === r).length })),
      confidence_distribution: [
        { range: "0-40%", count: filtered.filter((d) => d.confidence_score < 40).length },
        { range: "40-60%", count: filtered.filter((d) => d.confidence_score >= 40 && d.confidence_score < 60).length },
        { range: "60-80%", count: filtered.filter((d) => d.confidence_score >= 60 && d.confidence_score < 80).length },
        { range: "80-100%", count: filtered.filter((d) => d.confidence_score >= 80).length },
      ],
      evidence_reliability_distribution: [
        { band: "Low (<0.5)", count: relEv.filter((e) => e.reliability_score < 0.5).length },
        { band: "Moderate (0.5-0.75)", count: relEv.filter((e) => e.reliability_score >= 0.5 && e.reliability_score < 0.75).length },
        { band: "High (0.75+)", count: relEv.filter((e) => e.reliability_score >= 0.75).length },
      ],
      conflict_severity_distribution: ["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((s) => ({ severity: s, count: relConfs.filter((c) => c.severity === s).length })),
      missing_information_trends: [],
      calibration_summary: {
        latest_version: latestCal?.version_tag ?? null,
        status: latestCal?.status ?? "INSUFFICIENT_DATA",
        sample_count: latestCal?.sample_count ?? 0,
        brier_score: latestCal?.brier_score ?? null,
        expected_calibration_error: latestCal?.expected_calibration_error ?? null,
        accuracy: latestCal?.accuracy ?? null,
        reliability_bins: latestCal?.reliability_bins_json ?? [],
        notes: latestCal?.notes ?? "Calibration data insufficient.",
      },
    });
  }

  // POLICIES & SETTINGS
  if (path === "/api/policies" && method === "GET") return jsonRes(state.policies);

  const polPutMatch = path.match(/^\/api\/policies\/([^/]+)$/);
  if (polPutMatch && method === "PUT") {
    const pol = state.policies.find((p) => p.id === polPutMatch[1]);
    if (!pol) return jsonRes({ detail: "Policy not found." }, 404);
    const body = await req.json();
    Object.assign(pol, body);
    pol.version += 1;
    await saveState(state);
    return jsonRes(pol);
  }

  if (path === "/api/settings" && method === "GET") {
    return jsonRes({ ...state.settings, demo_mode: true, llm_enabled: false, llm_provider: "none", database_dialect: "netlify-blobs" });
  }

  if (path === "/api/settings" && method === "PUT") {
    const body = await req.json();
    const nextHigh = body.confidence_high_threshold ?? state.settings.confidence_high_threshold;
    const nextMed = body.confidence_medium_threshold ?? state.settings.confidence_medium_threshold;
    if (nextMed >= nextHigh) return jsonRes({ detail: "Medium threshold must be strictly lower than High threshold." }, 400);
    Object.assign(state.settings, body);
    await saveState(state);
    return jsonRes({ ...state.settings, demo_mode: true, llm_enabled: false, llm_provider: "none", database_dialect: "netlify-blobs" });
  }

  return jsonRes({ detail: `Route not found: ${method} ${path}` }, 404);
};

export const config: Config = {
  path: ["/api/*", "/health"],
};
