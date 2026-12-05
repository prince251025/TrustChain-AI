import { createHash, randomUUID } from "node:crypto";

export interface StoreState {
  applications: any[];
  evidence: any[];
  conflicts: any[];
  policies: any[];
  decisions: any[];
  audits: any[];
  outcomes: any[];
  feedback_events: any[];
  errors: any[];
  calibrations: any[];
  settings: {
    confidence_high_threshold: number;
    confidence_medium_threshold: number;
    calibration_min_samples: number;
    auto_review_on_high_conflict: boolean;
  };
}

export const DEFAULT_POLICIES = [
  {
    id: "pol-001",
    policy_code: "POL-001",
    name: "Minimum Credit Score Threshold",
    description: "Applicant credit score must meet minimum configured threshold.",
    rule_type: "MIN_CREDIT_SCORE",
    condition_text: "credit_score >= 650",
    threshold_config_json: { min_credit_score: 650 },
    severity: "MANDATORY",
    is_active: true,
    version: 1,
    updated_at: new Date().toISOString(),
  },
  {
    id: "pol-002",
    policy_code: "POL-002",
    name: "Maximum Debt-to-Income Ratio",
    description: "Estimated monthly debt obligations including proposed EMI must not exceed configured limit.",
    rule_type: "MAX_DEBT_TO_INCOME",
    condition_text: "estimated_dti_ratio <= 0.55",
    threshold_config_json: { max_dti_ratio: 0.55, assumed_tenure_months: 36 },
    severity: "MANDATORY",
    is_active: true,
    version: 1,
    updated_at: new Date().toISOString(),
  },
  {
    id: "pol-003",
    policy_code: "POL-003",
    name: "Required Documentary Evidence Coverage",
    description: "Critical evidence categories (FINANCIAL, CREDIT, IDENTITY, EMPLOYMENT) must be present.",
    rule_type: "REQUIRED_DOCS",
    condition_text: "required_categories present",
    threshold_config_json: { required_categories: ["FINANCIAL", "CREDIT", "IDENTITY", "EMPLOYMENT"] },
    severity: "MANDATORY",
    is_active: true,
    version: 1,
    updated_at: new Date().toISOString(),
  },
  {
    id: "pol-004",
    policy_code: "POL-004",
    name: "High-Severity Conflict Escalation",
    description: "Any unresolved HIGH or CRITICAL conflict blocks automatic approval and mandates human review.",
    rule_type: "HIGH_CONFLICT_REVIEW",
    condition_text: "unresolved_high_or_critical_conflicts == 0",
    threshold_config_json: { blocking_severities: ["HIGH", "CRITICAL"] },
    severity: "MANDATORY",
    is_active: true,
    version: 1,
    updated_at: new Date().toISOString(),
  },
  {
    id: "pol-005",
    policy_code: "POL-005",
    name: "Income Consistency Tolerance",
    description: "Cross-source monthly income discrepancy must remain within acceptable tolerance.",
    rule_type: "INCOME_CONSISTENCY",
    condition_text: "income_variance_pct <= 5.0",
    threshold_config_json: { max_variance_pct: 5.0 },
    severity: "WARNING",
    is_active: true,
    version: 1,
    updated_at: new Date().toISOString(),
  },
  {
    id: "pol-006",
    policy_code: "POL-006",
    name: "Minimum Employment Tenure",
    description: "Applicant should demonstrate stable employment duration.",
    rule_type: "EMPLOYMENT_MIN_MONTHS",
    condition_text: "employment_duration_months >= 6",
    threshold_config_json: { min_months: 6 },
    severity: "WARNING",
    is_active: true,
    version: 1,
    updated_at: new Date().toISOString(),
  },
  {
    id: "pol-007",
    policy_code: "POL-007",
    name: "No Prior Loan Default",
    description: "Confirmed previous loan default requires rejection or mandatory manual review.",
    rule_type: "NO_DEFAULT_HISTORY",
    condition_text: "repayment_status != DEFAULTED",
    threshold_config_json: { blocked_statuses: ["DEFAULTED"] },
    severity: "MANDATORY",
    is_active: true,
    version: 1,
    updated_at: new Date().toISOString(),
  },
];

export function initialState(): StoreState {
  return {
    applications: [],
    evidence: [],
    conflicts: [],
    policies: JSON.parse(JSON.stringify(DEFAULT_POLICIES)),
    decisions: [],
    audits: [],
    outcomes: [],
    feedback_events: [],
    errors: [],
    calibrations: [],
    settings: {
      confidence_high_threshold: 80,
      confidence_medium_threshold: 60,
      calibration_min_samples: 5,
      auto_review_on_high_conflict: true,
    },
  };
}

export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function sha256Bytes(buf: Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}

function sortKeys(obj: any): any {
  if (Array.isArray(obj)) return obj.map(sortKeys);
  if (obj && typeof obj === "object") {
    return Object.keys(obj)
      .sort()
      .reduce<Record<string, any>>((acc, k) => {
        acc[k] = sortKeys(obj[k]);
        return acc;
      }, {});
  }
  return obj;
}

export function computeAuditHash(payload: any, previousHash: string): string {
  const canonical = JSON.stringify(sortKeys(payload));
  return sha256Text(`${previousHash}|${canonical}`);
}

export function calculateReliability(
  sourceType: string,
  verificationStatus: string,
  extractionConfidence: number,
  facts: any[],
  docDateIso?: string | null,
  parseError?: string | null
) {
  const baseMap: Record<string, number> = {
    CREDIT_BUREAU_API: 0.92,
    JSON_REPORT: 0.85,
    CSV_STATEMENT: 0.84,
    XLSX_LEDGER: 0.82,
    PDF_DOCUMENT: 0.78,
    TXT_NOTE: 0.62,
    APPLICANT_FORM: 0.5,
  };
  const verifMap: Record<string, number> = {
    UPLOADED: -0.1,
    PARSED: 0,
    VALIDATED: 0.06,
    INDEPENDENTLY_VERIFIED: 0.12,
  };
  const base = baseMap[sourceType] ?? 0.65;
  const verifAdj = verifMap[verificationStatus] ?? 0;
  const compAdj = facts.length >= 2 ? 0.04 : facts.length === 1 ? 0.01 : -0.1;
  const extAdj = Number(((extractionConfidence - 0.75) * 0.25).toFixed(3));
  let freshAdj = 0;
  let ageDays: number | null = null;
  if (docDateIso) {
    ageDays = Math.floor((Date.now() - new Date(docDateIso).getTime()) / 86400000);
    if (ageDays < 0) freshAdj = -0.15;
    else if (ageDays <= 90) freshAdj = 0.03;
    else if (ageDays <= 180) freshAdj = 0;
    else if (ageDays <= 365) freshAdj = -0.1;
    else freshAdj = -0.22;
  }
  const parsePenalty = parseError ? -0.35 : 0;
  const score = Number(Math.max(0.05, Math.min(0.99, base + verifAdj + compAdj + extAdj + freshAdj + parsePenalty)).toFixed(3));
  return {
    score,
    breakdown: {
      source_type: sourceType,
      base_source_reliability: base,
      verification_status: verificationStatus,
      verification_adjustment: verifAdj,
      completeness_adjustment: compAdj,
      extraction_quality_adjustment: extAdj,
      freshness_adjustment: freshAdj,
      document_age_days: ageDays,
      parse_error_penalty: parsePenalty,
      final_reliability_score: score,
    },
  };
}

export function parseUploadedDocument(filename: string, bytes: Uint8Array) {
  const ext = filename.includes(".") ? `.${filename.split(".").pop()!.toLowerCase()}` : ".txt";
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const facts: any[] = [];
  let docDate: string | null = null;
  let parseError: string | null = null;

  try {
    if (ext === ".json") {
      const data = JSON.parse(text);
      const map: Record<string, [string, string | null]> = {
        monthly_income: ["monthly_income", "INR"],
        salary: ["monthly_income", "INR"],
        salary_credit: ["monthly_income", "INR"],
        credit_score: ["credit_score", "POINTS"],
        cibil_score: ["credit_score", "POINTS"],
        existing_debt: ["existing_debt", "INR"],
        active_loans: ["existing_debt", "INR"],
        employment_duration_months: ["employment_duration_months", "MONTHS"],
        repayment_status: ["repayment_status", null],
      };
      for (const [k, v] of Object.entries(data)) {
        const lk = k.toLowerCase();
        if (map[lk]) {
          facts.push({ key: map[lk][0], value: v, unit: map[lk][1], raw_text: `${k}: ${v}`, fact_type: "OBSERVED", confidence: 0.94 });
        } else if (["document_date", "date", "statement_date"].includes(lk) && typeof v === "string") {
          const d = new Date(v);
          if (!Number.isNaN(d.getTime())) {
            docDate = d.toISOString();
            facts.push({ key: "document_date", value: docDate.slice(0, 10), unit: "ISO_DATE", raw_text: `${k}: ${v}`, fact_type: "OBSERVED", confidence: 0.94 });
          }
        }
      }
    } else if (ext === ".csv") {
      const lines = text.trim().split(/\r?\n/).filter(Boolean);
      if (lines.length >= 2) {
        const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
        const rows = lines.slice(1).map((l) => l.split(",").map((x) => x.trim()));
        const incomeIdx = headers.findIndex((h) => ["monthly_income", "salary_credit", "credit", "salary", "income"].includes(h));
        if (incomeIdx >= 0) {
          const vals = rows.map((r) => Number(r[incomeIdx])).filter((n) => !Number.isNaN(n) && n > 0);
          if (vals.length) {
            const avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
            facts.push({ key: "monthly_income", value: avg, unit: "INR", raw_text: `CSV ${headers[incomeIdx]} mean=${avg}`, fact_type: "OBSERVED", confidence: 0.91 });
          }
        }
        const dateIdx = headers.findIndex((h) => ["date", "statement_date", "document_date"].includes(h));
        if (dateIdx >= 0 && rows.length) {
          const d = new Date(rows[rows.length - 1][dateIdx]);
          if (!Number.isNaN(d.getTime())) {
            docDate = d.toISOString();
            facts.push({ key: "document_date", value: docDate.slice(0, 10), unit: "ISO_DATE", raw_text: `CSV date: ${docDate.slice(0, 10)}`, fact_type: "OBSERVED", confidence: 0.89 });
          }
        }
      }
    } else {
      // TXT / PDF text extraction fallback
      const incMatch = text.match(/(?:monthly\s+salary|salary\s+credit|monthly\s+income|salary)\s*[:=\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)/i);
      if (incMatch) {
        facts.push({ key: "monthly_income", value: Number(incMatch[1].replace(/,/g, "")), unit: "INR", raw_text: incMatch[0], fact_type: "OBSERVED", confidence: 0.88 });
      }
      const scoreMatch = text.match(/(?:credit\s+score|cibil\s+score|score)\s*[:=\-]?\s*(\d{3})/i);
      if (scoreMatch) {
        facts.push({ key: "credit_score", value: Number(scoreMatch[1]), unit: "POINTS", raw_text: scoreMatch[0], fact_type: "OBSERVED", confidence: 0.88 });
      }
      const debtMatch = text.match(/(?:existing\s+debt|active\s+loan|outstanding\s+debt)\s*[:=\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)/i);
      if (debtMatch) {
        facts.push({ key: "existing_debt", value: Number(debtMatch[1].replace(/,/g, "")), unit: "INR", raw_text: debtMatch[0], fact_type: "OBSERVED", confidence: 0.86 });
      }
      const dateMatch = text.match(/(?:document\s+date|date)\s*[:=\-]?\s*(\d{4}-\d{2}-\d{2})/i);
      if (dateMatch) {
        const d = new Date(dateMatch[1]);
        if (!Number.isNaN(d.getTime())) {
          docDate = d.toISOString();
          facts.push({ key: "document_date", value: dateMatch[1], unit: "ISO_DATE", raw_text: dateMatch[0], fact_type: "OBSERVED", confidence: 0.9 });
        }
      }
    }
  } catch (e: any) {
    parseError = `Malformed ${ext.toUpperCase()} content: ${e?.message || "parse error"}`;
  }

  const extraction_confidence = parseError ? 0.15 : facts.length ? Number((facts.reduce((a, f) => a + f.confidence, 0) / facts.length).toFixed(3)) : 0.45;
  return {
    facts,
    document_date: docDate,
    original_value_summary: text.slice(0, 400) || `Uploaded ${ext} (${bytes.length} bytes)`,
    normalized_value_summary: facts.length ? facts.map((f) => `${f.key}=${f.value}${f.unit ? ` ${f.unit}` : ""}`).join("; ") : "No structured loan facts extracted",
    extraction_confidence,
    parse_error: parseError,
    metadata: { extension: ext, facts_extracted_count: facts.length, parse_status: parseError ? "FAILED" : facts.length ? "PARSED" : "PARSED_NO_FACTS" },
  };
}

export function ensureApplicantFormEvidence(state: StoreState, app: any) {
  const existing = state.evidence.find((e) => e.application_id === app.id && e.source_type === "APPLICANT_FORM");
  if (existing) return existing;
  const facts = [
    { key: "monthly_income", value: app.monthly_income, unit: "INR", raw_text: `Stated monthly income: ${app.monthly_income}`, fact_type: "UNVERIFIED_CLAIM", confidence: 0.6 },
    { key: "credit_score", value: app.credit_score, unit: "POINTS", raw_text: `Stated credit score: ${app.credit_score}`, fact_type: "UNVERIFIED_CLAIM", confidence: 0.6 },
    { key: "existing_debt", value: app.existing_debt, unit: "INR", raw_text: `Stated existing debt: ${app.existing_debt}`, fact_type: "UNVERIFIED_CLAIM", confidence: 0.6 },
    { key: "employment_duration_months", value: app.employment_duration_months, unit: "MONTHS", raw_text: `Stated tenure: ${app.employment_duration_months} months`, fact_type: "UNVERIFIED_CLAIM", confidence: 0.6 },
    { key: "repayment_status", value: app.previous_repayment_status, unit: null, raw_text: `Stated repayment: ${app.previous_repayment_status}`, fact_type: "UNVERIFIED_CLAIM", confidence: 0.6 },
  ];
  const rel = calculateReliability("APPLICANT_FORM", "VALIDATED", 1.0, facts, app.application_date);
  const item = {
    id: randomUUID(),
    application_id: app.id,
    category: "SUPPORTING",
    source_name: "Loan Application Form (Self-Reported)",
    source_type: "APPLICANT_FORM",
    file_name: null,
    file_size: null,
    file_hash_sha256: null,
    mime_type: null,
    verification_status: "VALIDATED",
    fact_type: "UNVERIFIED_CLAIM",
    reliability_score: rel.score,
    extraction_confidence: 1.0,
    reliability_breakdown_json: rel.breakdown,
    extracted_facts_json: facts,
    original_value_summary: `Application ${app.application_code} self-reported profile`,
    normalized_value_summary: `income=${app.monthly_income}; credit_score=${app.credit_score}; debt=${app.existing_debt}`,
    document_date: app.application_date,
    upload_timestamp: new Date().toISOString(),
    metadata_json: { origin: "application_form" },
    is_demo: Boolean(app.is_demo),
  };
  state.evidence.push(item);
  return item;
}

export function runDecisionPipeline(state: StoreState, app: any) {
  ensureApplicantFormEvidence(state, app);
  const evItems = state.evidence.filter((e) => e.application_id === app.id);
  const docEv = evItems.filter((e) => e.source_type !== "APPLICANT_FORM");

  // Remove prior unresolved unlinked conflicts for this app
  state.conflicts = state.conflicts.filter((c) => !(c.application_id === app.id && !c.decision_id));

  const newConflicts: any[] = [];
  const now = Date.now();

  // Duplicate SHA-256 check
  const hashGroups: Record<string, any[]> = {};
  for (const e of evItems) {
    if (e.file_hash_sha256) {
      hashGroups[e.file_hash_sha256] = hashGroups[e.file_hash_sha256] || [];
      hashGroups[e.file_hash_sha256].push(e);
    }
  }
  for (const [h, items] of Object.entries(hashGroups)) {
    if (items.length > 1) {
      newConflicts.push({
        id: randomUUID(),
        application_id: app.id,
        decision_id: null,
        evidence_ids_json: items.map((i) => i.id),
        conflict_category: "DUPLICATE_RECORD",
        severity: "MEDIUM",
        title: "Duplicate Evidence File Detected",
        explanation: `Identical SHA-256 (${h.slice(0, 12)}...) submitted across ${items.length} records.`,
        potential_impact: "May artificially inflate corroboration.",
        resolution_status: "UNRESOLVED",
        recommended_action: "Deduplicate records and provide distinct sources.",
        details_json: { sha256: h },
        created_at: new Date().toISOString(),
      });
    }
  }

  // Outdated / future date check
  for (const e of docEv) {
    if (!e.document_date) continue;
    const ageDays = Math.floor((now - new Date(e.document_date).getTime()) / 86400000);
    if (ageDays > 180) {
      newConflicts.push({
        id: randomUUID(),
        application_id: app.id,
        decision_id: null,
        evidence_ids_json: [e.id],
        conflict_category: "OUTDATED_INFORMATION",
        severity: ageDays > 365 ? "HIGH" : "MEDIUM",
        title: `Outdated Evidence: ${e.source_name}`,
        explanation: `Document '${e.source_name}' is ${ageDays} days old, exceeding the 180-day freshness window.`,
        potential_impact: "Applicant employment or financial status may have changed.",
        resolution_status: "UNRESOLVED",
        recommended_action: "Request updated documentation issued within the last 180 days.",
        details_json: { age_days: ageDays },
        created_at: new Date().toISOString(),
      });
    }
  }

  // Collect facts across sources
  const obsByKey: Record<string, Array<{ ev: any; val: any }>> = {};
  for (const e of evItems) {
    for (const f of e.extracted_facts_json || []) {
      if (f.key && f.value !== null && f.value !== undefined) {
        obsByKey[f.key] = obsByKey[f.key] || [];
        obsByKey[f.key].push({ ev: e, val: f.value });
      }
    }
  }

  // Monthly income discrepancy
  const incObs = (obsByKey.monthly_income || []).map((x) => ({ ev: x.ev, val: Number(x.val) })).filter((x) => !Number.isNaN(x.val));
  if (incObs.length >= 2) {
    const vals = incObs.map((x) => x.val);
    const maxV = Math.max(...vals);
    const minV = Math.min(...vals);
    if (maxV > 0) {
      const variancePct = Number((((maxV - minV) / maxV) * 100).toFixed(2));
      if (variancePct >= 2.0) {
        const sev = variancePct >= 25 ? "CRITICAL" : variancePct >= 10 ? "HIGH" : "MEDIUM";
        newConflicts.push({
          id: randomUUID(),
          application_id: app.id,
          decision_id: null,
          evidence_ids_json: incObs.map((x) => x.ev.id),
          conflict_category: "NUMERICAL_DISCREPANCY",
          severity: sev,
          title: "Monthly Income Discrepancy Across Sources",
          explanation: `Reported monthly income differs by ${variancePct}% (₹${(maxV - minV).toLocaleString("en-IN")} spread): ${incObs
            .map((x) => `${x.ev.source_name}: ₹${x.val.toLocaleString("en-IN")}`)
            .join("; ")}.`,
          potential_impact: "Debt-to-income ratio and affordability estimates may be overstated.",
          resolution_status: "UNRESOLVED",
          recommended_action: "Reconcile payroll deductions with employer HR or audited bank statements.",
          details_json: { field: "monthly_income", variance_pct: variancePct, min_value: minV, max_value: maxV },
          created_at: new Date().toISOString(),
        });
      }
    }
  }

  // Existing debt contradiction
  const debtObs = (obsByKey.existing_debt || []).map((x) => ({ ev: x.ev, val: Number(x.val) })).filter((x) => !Number.isNaN(x.val));
  if (debtObs.length >= 2) {
    const vals = debtObs.map((x) => x.val);
    const maxD = Math.max(...vals);
    const minD = Math.min(...vals);
    if (minD === 0 && maxD > 0) {
      newConflicts.push({
        id: randomUUID(),
        application_id: app.id,
        decision_id: null,
        evidence_ids_json: debtObs.map((x) => x.ev.id),
        conflict_category: "CONTRADICTORY_STATEMENT",
        severity: maxD >= 50000 ? "HIGH" : "MEDIUM",
        title: "Undisclosed Existing Debt Contradiction",
        explanation: `One source reports ₹0 existing debt while documentary/bureau evidence indicates ₹${maxD.toLocaleString("en-IN")} in active obligations.`,
        potential_impact: "Undisclosed liabilities distort repayment capacity.",
        resolution_status: "UNRESOLVED",
        recommended_action: "Require applicant explanation and lender EMI schedule.",
        details_json: { field: "existing_debt" },
        created_at: new Date().toISOString(),
      });
    }
  }

  // Low reliability / unsupported claims
  if (docEv.length === 0) {
    const formEv = evItems.find((e) => e.source_type === "APPLICANT_FORM");
    newConflicts.push({
      id: randomUUID(),
      application_id: app.id,
      decision_id: null,
      evidence_ids_json: formEv ? [formEv.id] : [],
      conflict_category: "UNSUPPORTED_CLAIM",
      severity: "HIGH",
      title: "All Application Claims Uncorroborated",
      explanation: "Zero external documents uploaded; all values rely on self-reported form inputs.",
      potential_impact: "Automated approval on unverified claims violates lending controls.",
      resolution_status: "UNRESOLVED",
      recommended_action: "Upload supporting financial, identity, employment, and credit documents.",
      details_json: { reason: "no_documentary_evidence" },
      created_at: new Date().toISOString(),
    });
  } else {
    for (const e of docEv) {
      if (e.reliability_score < 0.45) {
        newConflicts.push({
          id: randomUUID(),
          application_id: app.id,
          decision_id: null,
          evidence_ids_json: [e.id],
          conflict_category: "UNSUPPORTED_CLAIM",
          severity: "MEDIUM",
          title: `Low-Reliability Evidence Source: ${e.source_name}`,
          explanation: `Source '${e.source_name}' scored ${(e.reliability_score * 100).toFixed(0)}% reliability.`,
          potential_impact: "Low-trust source cannot validate critical loan criteria.",
          resolution_status: "UNRESOLVED",
          recommended_action: "Verify document authenticity or replace with an official statement.",
          details_json: { reliability_score: e.reliability_score },
          created_at: new Date().toISOString(),
        });
      }
    }
  }

  // Missing info
  const presentCats = new Set(docEv.map((e) => e.category));
  const missingInfo: any[] = [];
  for (const cat of ["FINANCIAL", "IDENTITY", "EMPLOYMENT", "CREDIT"]) {
    if (!presentCats.has(cat)) {
      missingInfo.push({
        field_or_category: cat,
        severity: cat === "FINANCIAL" || cat === "CREDIT" ? "CRITICAL" : "HIGH",
        description: `Missing required ${cat.toLowerCase()} verification document.`,
        impact: `Cannot verify ${cat.toLowerCase()} claims independently.`,
        recommended_action: `Request ${cat.toLowerCase()} documentation from applicant.`,
      });
    }
  }

  // Authoritative facts helper
  const authFact = (key: string, fallback: any) => {
    const cands: Array<{ rel: number; val: any }> = [];
    for (const e of docEv) {
      for (const f of e.extracted_facts_json || []) {
        if (f.key === key && f.value !== null && f.value !== undefined) {
          cands.push({ rel: e.reliability_score, val: f.value });
        }
      }
    }
    if (cands.length) {
      cands.sort((a, b) => b.rel - a.rel);
      return cands[0].val;
    }
    return fallback;
  };

  const authCredit = Number(authFact("credit_score", app.credit_score));
  const authIncome = Number(authFact("monthly_income", app.monthly_income));
  const authDebt = Number(authFact("existing_debt", app.existing_debt));
  const authRepay = String(authFact("repayment_status", app.previous_repayment_status)).toUpperCase();

  // Policies
  const activePolicies = state.policies.filter((p) => p.is_active);
  const policyEvals = activePolicies.map((pol) => {
    const cfg = pol.threshold_config_json || {};
    let result = "NOT_EVALUATED";
    let explanation = "";
    if (pol.rule_type === "MIN_CREDIT_SCORE") {
      const min = Number(cfg.min_credit_score ?? 650);
      result = authCredit >= min ? "PASS" : "FAIL";
      explanation = authCredit >= min ? `Credit score ${authCredit} meets minimum ${min}.` : `Credit score ${authCredit} is below minimum ${min}.`;
    } else if (pol.rule_type === "MAX_DEBT_TO_INCOME") {
      const maxDti = Number(cfg.max_dti_ratio ?? 0.55);
      const tenure = Number(cfg.assumed_tenure_months ?? 36);
      const estDebt = authDebt / 24 + app.requested_amount / Math.max(1, tenure);
      const dti = authIncome > 0 ? Number((estDebt / authIncome).toFixed(3)) : 99;
      result = authIncome > 0 && dti <= maxDti ? "PASS" : pol.severity === "MANDATORY" ? "FAIL" : "WARNING";
      explanation = authIncome > 0 ? `Estimated DTI ${dti} vs limit ${maxDti}.` : "Income missing or zero.";
    } else if (pol.rule_type === "REQUIRED_DOCS") {
      const req = cfg.required_categories || ["FINANCIAL", "CREDIT", "IDENTITY", "EMPLOYMENT"];
      const miss = req.filter((c: string) => !presentCats.has(c));
      result = miss.length === 0 ? "PASS" : "FAIL";
      explanation = miss.length === 0 ? "All required documentary categories present." : `Missing categories: ${miss.join(", ")}.`;
    } else if (pol.rule_type === "HIGH_CONFLICT_REVIEW") {
      const hits = newConflicts.filter((c) => ["HIGH", "CRITICAL"].includes(c.severity));
      result = hits.length === 0 ? "PASS" : "FAIL";
      explanation = hits.length === 0 ? "No unresolved HIGH or CRITICAL conflicts." : `Detected ${hits.length} blocking conflict(s).`;
    } else if (pol.rule_type === "INCOME_CONSISTENCY") {
      const maxVar = Number(cfg.max_variance_pct ?? 5.0);
      const incC = newConflicts.filter((c) => c.conflict_category === "NUMERICAL_DISCREPANCY" && c.details_json?.field === "monthly_income");
      const v = incC.length ? Math.max(...incC.map((c) => Number(c.details_json?.variance_pct || 0))) : 0;
      result = v <= maxVar ? "PASS" : "WARNING";
      explanation = v <= maxVar ? "Income consistent across sources." : `Income variance ${v}% exceeds ${maxVar}%.`;
    } else if (pol.rule_type === "EMPLOYMENT_MIN_MONTHS") {
      const minM = Number(cfg.min_months ?? 6);
      result = app.employment_duration_months >= minM ? "PASS" : "WARNING";
      explanation = `Employment tenure ${app.employment_duration_months} months (preferred >= ${minM}).`;
    } else if (pol.rule_type === "NO_DEFAULT_HISTORY") {
      result = authRepay === "DEFAULTED" ? "FAIL" : authRepay === "LATE" ? "WARNING" : "PASS";
      explanation = `Repayment history status '${authRepay}'.`;
    }
    return {
      policy_id: pol.id,
      policy_code: pol.policy_code,
      name: pol.name,
      description: pol.description,
      condition: pol.condition_text,
      severity: pol.severity,
      status: "ACTIVE",
      result,
      explanation,
      version: pol.version,
    };
  });

  // Confidence calculation
  const avgExt = docEv.length ? docEv.reduce((a, e) => a + e.extraction_confidence, 0) / docEv.length : 0.25;
  const avgRel = docEv.length ? docEv.reduce((a, e) => a + e.reliability_score, 0) / docEv.length : 0.2;
  const coreCats = ["FINANCIAL", "CREDIT", "IDENTITY", "EMPLOYMENT"];
  const covered = coreCats.filter((c) => presentCats.has(c)).length;
  const agreementRatio = Math.max(0, 1 - newConflicts.length * 0.28);
  const matured = state.outcomes.filter((o) => o.eligible_for_learning && o.prediction_correct !== null);
  const histPts = matured.length >= 3 ? Number(((matured.filter((o) => o.prediction_correct).length / matured.length) * 15).toFixed(2)) : 10.5;

  const extPts = Number((avgExt * 25).toFixed(2));
  const relPts = Number((avgRel * 25).toFixed(2));
  const compPts = Number(((covered / 4) * 20).toFixed(2));
  const agrPts = Number((agreementRatio * 15).toFixed(2));
  const gross = extPts + relPts + compPts + agrPts + histPts;

  const sevPen: Record<string, number> = { LOW: 4, MEDIUM: 10, HIGH: 18, CRITICAL: 28 };
  const confPen = Math.min(45, newConflicts.reduce((a, c) => a + (sevPen[c.severity] || 8), 0));
  const missPen = Math.min(28, missingInfo.reduce((a, m) => a + (["HIGH", "CRITICAL"].includes(m.severity) ? 8 : 4), 0));
  const rawConf = Number(Math.max(8, Math.min(97, gross - confPen - missPen)).toFixed(2));

  const activeCal = state.calibrations.find((c) => c.status === "ACTIVE");
  let calScore: number | null = null;
  let calStatus = "INSUFFICIENT_DATA";
  if (activeCal && activeCal.calibration_params_json?.mean_emp_acc) {
    // Smooth shrinkage toward empirical accuracy when calibration is active
    calScore = Number((rawConf * 0.75 + activeCal.calibration_params_json.mean_emp_acc * 100 * 0.25).toFixed(2));
    calStatus = "CALIBRATION_ACTIVE";
  }
  const finalConf = calScore ?? rawConf;
  const level = finalConf >= state.settings.confidence_high_threshold ? "HIGH" : finalConf >= state.settings.confidence_medium_threshold ? "MEDIUM" : "LOW";

  // Final result
  const mandFails = policyEvals.filter((p) => p.severity === "MANDATORY" && p.result === "FAIL");
  const hardFails = mandFails.filter((p) => ["POL-001", "POL-002", "POL-007"].includes(p.policy_code));
  const highConfs = newConflicts.filter((c) => ["HIGH", "CRITICAL"].includes(c.severity));
  const critMiss = missingInfo.filter((m) => ["HIGH", "CRITICAL"].includes(m.severity));

  let result = "APPROVE";
  if (hardFails.length && !highConfs.length && !critMiss.length) {
    result = "REJECT";
  } else if (highConfs.length || critMiss.length || mandFails.some((p) => ["POL-003", "POL-004"].includes(p.policy_code))) {
    const confirmedHard = hardFails.some((p) => ["POL-001", "POL-007"].includes(p.policy_code)) && docEv.some((e) => e.category === "CREDIT" && e.reliability_score >= 0.75);
    result = confirmedHard && !highConfs.length ? "REJECT" : "NEEDS_REVIEW";
  } else if (mandFails.length) {
    result = "REJECT";
  } else if (level === "LOW" || policyEvals.filter((p) => p.result === "WARNING").length >= 2) {
    result = "NEEDS_REVIEW";
  }

  const decisionId = randomUUID();
  newConflicts.forEach((c) => {
    c.decision_id = decisionId;
    state.conflicts.push(c);
  });

  const reasoningFactors = [
    { title: "Evidence Coverage & Provenance", impact: docEv.length >= 3 ? "POSITIVE" : "NEUTRAL", detail: `Evaluated ${docEv.length} documentary source(s) plus self-reported application claims.` },
    ...policyEvals.filter((p) => p.result !== "NOT_EVALUATED").map((p) => ({ title: p.result === "PASS" ? p.name : `${p.name} (${p.result})`, impact: p.result === "PASS" ? "POSITIVE" : "NEGATIVE", detail: p.explanation })),
  ];
  const riskIndicators = [
    ...policyEvals.filter((p) => ["FAIL", "WARNING"].includes(p.result)).map((p) => ({ indicator: p.name, severity: p.severity === "MANDATORY" ? "HIGH" : "MEDIUM", detail: p.explanation })),
    ...newConflicts.map((c) => ({ indicator: c.title, severity: c.severity, detail: c.explanation })),
  ];
  const recommendedActions = Array.from(new Set([...newConflicts.map((c) => c.recommended_action), ...missingInfo.map((m) => m.recommended_action)]));
  if (!recommendedActions.length) {
    recommendedActions.push(result === "APPROVE" ? "Proceed with disbursement and schedule 6-month outcome check." : "Review policy failure details with risk officer.");
  }

  const explanation =
    result === "APPROVE"
      ? `Decision APPROVE issued for ${app.applicant_name} with ${finalConf.toFixed(1)}% (${level}) evidence confidence. All mandatory policies passed with zero blocking conflicts.`
      : result === "REJECT"
      ? `Decision REJECT issued for ${app.applicant_name} with ${finalConf.toFixed(1)}% (${level}) evidence confidence due to mandatory policy failure(s): ${mandFails.map((p) => p.name).join(", ")}.`
      : `Decision NEEDS_REVIEW issued for ${app.applicant_name} with ${finalConf.toFixed(1)}% (${level}) evidence confidence. Detected ${newConflicts.length} conflict(s) and ${missingInfo.length} missing evidence gap(s).`;

  const decision = {
    id: decisionId,
    application_id: app.id,
    result,
    confidence_score: finalConf,
    confidence_level: level,
    calibration_status: calStatus,
    calibrated_confidence: calScore,
    confidence_breakdown_json: {
      positive_contributions: [
        { factor: "Evidence Extraction Quality", weight_max: 25, score: extPts, detail: `Average extraction ${(avgExt * 100).toFixed(1)}% across ${docEv.length} doc(s).` },
        { factor: "Source Reliability & Verification", weight_max: 25, score: relPts, detail: `Average source reliability ${(avgRel * 100).toFixed(1)}%.` },
        { factor: "Evidence Completeness", weight_max: 20, score: compPts, detail: `${covered}/4 core categories present.` },
        { factor: "Cross-Source Agreement", weight_max: 15, score: agrPts, detail: `${newConflicts.length} conflict(s) detected.` },
        { factor: "Historical Calibration Prior", weight_max: 15, score: histPts, detail: matured.length >= 3 ? `From ${matured.length} matured outcomes.` : "Conservative neutral prior." },
      ],
      deductions: [
        { factor: "Unresolved Evidence Conflicts", penalty: -confPen, detail: `${newConflicts.length} conflict(s) penalized.` },
        { factor: "Missing Required Information", penalty: -missPen, detail: `${missingInfo.length} missing evidence gap(s).` },
      ],
      gross_score: Number(gross.toFixed(2)),
      raw_uncalibrated_score: rawConf,
      calibrated_score: calScore,
      final_score: finalConf,
      thresholds: { high: state.settings.confidence_high_threshold, medium: state.settings.confidence_medium_threshold },
      calibration_note: calStatus === "CALIBRATION_ACTIVE" ? `Calibrated via ${activeCal.version_tag}` : "Calibration data insufficient. Displaying transparent weighted evidence confidence.",
      disclaimer: "Confidence measures evidence completeness, agreement, and reliability — not probability of repayment.",
    },
    reasoning_factors_json: reasoningFactors,
    missing_information_json: missingInfo,
    policy_evaluations_json: policyEvals,
    risk_indicators_json: riskIndicators,
    recommended_actions_json: recommendedActions,
    uncertainty_json: [...newConflicts.map((c) => `${c.conflict_category}: ${c.title}`), ...missingInfo.map((m) => `Missing ${m.field_or_category}`)],
    explanation,
    llm_enhanced: false,
    model_version: "trustchain-engine-v1.0.0",
    policy_version_snapshot: activePolicies.map((p) => `${p.policy_code}:v${p.version}`).join("+"),
    calibration_version_id: activeCal?.id ?? null,
    is_demo: Boolean(app.is_demo),
    created_at: new Date().toISOString(),
  };

  app.status = "DECIDED";
  state.decisions.push(decision);
  appendAuditRecord(state, app, decision, evItems, newConflicts, "DECISION_CREATED", null, null);
  return decision;
}

export function appendAuditRecord(
  state: StoreState,
  app: any,
  decision: any,
  evItems: any[],
  conflicts: any[],
  eventType: string,
  outcomeDict: any,
  errDict: any
) {
  const prev = state.audits[state.audits.length - 1];
  const seq = prev ? prev.sequence_number + 1 : 1;
  const prevHash = prev ? prev.record_hash : "GENESIS";
  const auditId = randomUUID();
  const payload = {
    audit_id: auditId,
    decision_id: decision.id,
    application_id: app.id,
    application_code: app.application_code,
    created_at: decision.created_at,
    input_summary: {
      applicant_name: app.applicant_name,
      requested_amount: app.requested_amount,
      monthly_income_stated: app.monthly_income,
      credit_score_stated: app.credit_score,
      existing_debt_stated: app.existing_debt,
    },
    evidence_used: evItems.map((e) => ({ evidence_id: e.id, category: e.category, source_name: e.source_name, verification_status: e.verification_status, reliability_score: e.reliability_score, file_hash_sha256: e.file_hash_sha256 })),
    conflicting_evidence: conflicts.map((c) => ({ conflict_id: c.id, severity: c.severity, title: c.title, explanation: c.explanation })),
    missing_information: decision.missing_information_json,
    confidence: { score: decision.confidence_score, level: decision.confidence_level, calibration_status: decision.calibration_status, factor_breakdown: decision.confidence_breakdown_json },
    policy_evaluations: decision.policy_evaluations_json,
    decision: { result: decision.result, explanation: decision.explanation, llm_enhanced: false },
    model_version: decision.model_version,
    policy_version: decision.policy_version_snapshot,
    outcome: outcomeDict,
    error_attribution: errDict,
  };
  const record = {
    id: auditId,
    decision_id: decision.id,
    application_id: app.id,
    sequence_number: seq,
    event_type: eventType,
    previous_hash: prevHash,
    record_hash: computeAuditHash(payload, prevHash),
    payload_json: payload,
    created_at: new Date().toISOString(),
  };
  state.audits.push(record);
  return record;
}

export function submitOutcome(state: StoreState, decision: any, body: any) {
  const actual = body.actual_outcome;
  let predCorrect: boolean | null = null;
  let eligible = false;
  if (!["PENDING", "UNKNOWN"].includes(actual)) {
    if (decision.result === "APPROVE") {
      predCorrect = actual === "SUCCESS";
      eligible = true;
    } else if (decision.result === "REJECT") {
      predCorrect = actual === "FAILURE";
      eligible = true;
    } else {
      predCorrect = true;
      eligible = false;
    }
  }

  const outcome = {
    id: randomUUID(),
    decision_id: decision.id,
    actual_outcome: actual,
    outcome_date: body.outcome_date || new Date().toISOString(),
    observation_period_days: Number(body.observation_period_days || 180),
    repayment_status: body.repayment_status || "PAID_ON_TIME",
    financial_loss: Number(body.financial_loss || 0),
    feedback_notes: body.feedback_notes || "",
    supporting_evidence_ref: body.supporting_evidence_ref || null,
    prediction_correct: predCorrect,
    eligible_for_learning: eligible,
    is_demo: Boolean(decision.is_demo),
    created_at: new Date().toISOString(),
  };
  state.outcomes.push(outcome);
  state.feedback_events.push({ id: randomUUID(), decision_id: decision.id, outcome_id: outcome.id, event_type: "OUTCOME_SUBMITTED", created_at: outcome.created_at });

  let attribution: any = null;
  if (predCorrect === false) {
    const notesLower = outcome.feedback_notes.toLowerCase();
    const evs = state.evidence.filter((e) => e.application_id === decision.application_id && e.source_type !== "APPLICANT_FORM");
    let cat = "UNKNOWN_CAUSE";
    let certainty = "INSUFFICIENT_EVIDENCE";
    let sev = "MEDIUM";
    let cause = "Insufficient evidence to isolate a specific failure mode.";
    let expl = "Post-mortem investigation required.";
    let act = "Conduct manual credit post-mortem.";

    if (notesLower.includes("layoff") || notesLower.includes("external")) {
      cat = "UNEXPECTED_EXTERNAL_EVENT";
      certainty = "HYPOTHESIS";
      cause = "Post-decision external shock indicated in feedback notes.";
      expl = "External event occurred after origination.";
      act = "Track stress-test income buffer requirements.";
    } else if (notesLower.includes("inaccurate source") || notesLower.includes("fabricated") || notesLower.includes("fraud")) {
      cat = "INCORRECT_SOURCE_INFO";
      certainty = "CONFIRMED";
      sev = "CRITICAL";
      cause = "Underlying source document contained inaccurate figures.";
      expl = "Outcome audit confirmed submitted source values were inaccurate.";
      act = "Require independent issuer verification before approval.";
    } else if ((decision.missing_information_json || []).length > 0) {
      cat = "MISSING_EVIDENCE";
      certainty = "CONFIRMED";
      sev = "HIGH";
      cause = "Decision proceeded despite missing critical evidence.";
      expl = "Uncorroborated risk dimensions contributed to failure.";
      act = "Enforce POL-003 mandatory evidence coverage.";
    } else if (evs.some((e) => ["UPLOADED", "PARSED"].includes(e.verification_status))) {
      cat = "INCORRECT_RELIABILITY_ASSESSMENT";
      certainty = "HYPOTHESIS";
      sev = "MEDIUM";
      cause = "Parsed-only documents relied upon without independent verification.";
      expl = "Source verification remained at UPLOADED/PARSED.";
      act = "Require INDEPENDENTLY_VERIFIED status for high-value loans.";
    }

    attribution = {
      id: randomUUID(),
      decision_id: decision.id,
      outcome_id: outcome.id,
      expected_result: decision.result === "APPROVE" ? "REJECT or NEEDS_REVIEW" : "APPROVE",
      actual_result: actual,
      error_category: cat,
      attribution_certainty: certainty,
      severity: sev,
      supporting_evidence_json: [],
      likely_root_cause: cause,
      explanation: expl,
      recommended_corrective_action: act,
      is_demo: Boolean(decision.is_demo),
      created_at: new Date().toISOString(),
    };
    state.errors.push(attribution);
  }

  // Recalculate calibration
  const matured = state.outcomes.filter((o) => o.eligible_for_learning && o.prediction_correct !== null);
  const tag = `cal-v1.${state.calibrations.length}.0`;
  const reqN = state.settings.calibration_min_samples;
  let cal: any;
  if (matured.length < reqN) {
    cal = {
      id: randomUUID(),
      version_tag: tag,
      sample_count: matured.length,
      brier_score: null,
      expected_calibration_error: null,
      accuracy: matured.length ? Number((matured.filter((o) => o.prediction_correct).length / matured.length).toFixed(4)) : null,
      reliability_bins_json: [],
      calibration_params_json: { required_min_samples: reqN },
      status: "INSUFFICIENT_DATA",
      notes: `Calibration data insufficient (${matured.length}/${reqN} eligible labeled outcomes).`,
      activated_at: new Date().toISOString(),
    };
  } else {
    const decMap = new Map(state.decisions.map((d) => [d.id, d]));
    const pairs = matured.map((o) => ({ c: (decMap.get(o.decision_id)?.confidence_score ?? 70) / 100, y: o.prediction_correct ? 1 : 0 }));
    const brier = Number((pairs.reduce((a, p) => a + (p.c - p.y) ** 2, 0) / pairs.length).toFixed(4));
    const acc = Number((pairs.reduce((a, p) => a + p.y, 0) / pairs.length).toFixed(4));
    const edges: Array<[number, number]> = [[0, 0.2], [0.2, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 1.01]];
    let ece = 0;
    const bins = edges.map(([lo, hi]) => {
      const sub = pairs.filter((p) => p.c >= lo && p.c < hi);
      if (!sub.length) return { bin: `${lo * 100}-${Math.min(100, hi * 100)}%`, count: 0, avg_predicted_confidence: null, observed_accuracy: null, gap: null };
      const ac = sub.reduce((a, p) => a + p.c, 0) / sub.length;
      const aa = sub.reduce((a, p) => a + p.y, 0) / sub.length;
      ece += (sub.length / pairs.length) * Math.abs(aa - ac);
      return {
        bin: `${lo * 100}-${Math.min(100, hi * 100)}%`,
        count: sub.length,
        avg_predicted_confidence: Number((ac * 100).toFixed(2)),
        observed_accuracy: Number((aa * 100).toFixed(2)),
        gap: Number((Math.abs(aa - ac) * 100).toFixed(2)),
      };
    });
    state.calibrations.forEach((c) => { if (c.status === "ACTIVE") c.status = "ARCHIVED"; });
    cal = {
      id: randomUUID(),
      version_tag: tag,
      sample_count: matured.length,
      brier_score: brier,
      expected_calibration_error: Number(ece.toFixed(4)),
      accuracy: acc,
      reliability_bins_json: bins,
      calibration_params_json: { method: "empirical_bin_calibration", mean_emp_acc: acc },
      status: "ACTIVE",
      notes: `Activated calibration from ${matured.length} eligible labeled outcomes (Brier=${brier}, ECE=${ece.toFixed(4)}).`,
      activated_at: new Date().toISOString(),
    };
  }
  state.calibrations.push(cal);

  const app = state.applications.find((a) => a.id === decision.application_id);
  if (app) {
    const evs = state.evidence.filter((e) => e.application_id === app.id);
    const confs = state.conflicts.filter((c) => c.decision_id === decision.id);
    appendAuditRecord(state, app, decision, evs, confs, "OUTCOME_RECORDED", outcome, attribution);
  }
  return { outcome, error_attribution: attribution, calibration: cal };
}
