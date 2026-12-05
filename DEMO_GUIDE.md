# TrustChain AI — 5-Minute Live Hackathon Demo Guide

**Tagline:** *"Every Decision Has Evidence. Every Outcome Builds Trust."*

---

## Minute 0:00 – 0:45 | Problem & Clean Workspace Overview
1. Open **http://localhost:5173**.
2. Point out the clean workspace empty state — no fake hardcoded numbers.
3. Click **Load Demo Dataset** in the top bar.
   - Loads **11 realistic loan scenarios** (`DEMO-2026-001` through `DEMO-2026-011`) into the database, executes the 9-stage decision pipeline on each, and attaches historical outcomes to matured cases.
4. Show the Overview KPIs updating live from SQLite/PostgreSQL: Total Decisions, Approvals, Rejections, Needs Review, Evidence Conflicts, Average Confidence, and Prediction Accuracy.

## Minute 0:45 – 2:00 | Live Conflict Detection (Rahul Sharma Scenario)
1. Click **New Decision** in the sidebar.
2. Click **Prefill Rahul Sharma Demo Profile** (₹5,00,000 loan, ₹50,000 stated income, 780 credit score, ₹1,00,000 existing debt) and click **Save Application & Continue to Evidence**.
3. Upload contradictory evidence (or inspect preloaded `DEMO-2026-002` **Rahul Sharma** in **Decision History**):
   - Salary Slip PDF reporting **₹50,000**
   - Bank Statement CSV showing **₹48,000** salary credit
   - Credit Bureau JSON showing **780** score & **₹1,00,000** debt
4. Click **Analyze & Generate Decision** and watch the 9 real backend pipeline stages execute.
5. **Expected Output**:
   - Decision: **`NEEDS_REVIEW`** (TrustChain refuses to blindly approve despite a 780 credit score).
   - Conflict Panel highlights **Monthly Income Discrepancy Across Sources (4.0% spread: ₹50,000 vs ₹48,000)**.
   - **Explainable Confidence Breakdown** shows exact positive factor points and explicit conflict penalty deductions.

## Minute 2:00 – 3:00 | Interactive NetworkX Evidence Graph
1. Click **Open Evidence Graph** on Rahul Sharma's decision.
2. Point out the color-coded flow: `Applicant -> Application -> Source -> Evidence -> ExtractedFact -> Conflict / Policy -> Decision`.
3. Toggle **Highlight Conflicts Only** to isolate the red animated edges connecting the Salary Slip and Bank Statement to the `Conflict` node.
4. Click any `Evidence` or `ExtractedFact` node to inspect its SHA-256 hash, extraction confidence, and reliability breakdown in the right-hand **Node Provenance Inspector**.

## Minute 3:00 – 3:45 | Tamper-Evident Audit Trail & Verification
1. Open **Full Audit & Details** (or **Audit Trails** in the sidebar).
2. Click **Verify Hash Integrity** — confirms `record_hash` SHA-256 digest and `previous_hash` chain linkage are intact, while transparently displaying the hash-chain limitation notice.
3. Click **Download JSON** to export the machine-readable audit trace.

## Minute 3:45 – 5:00 | Outcome Feedback, Calibration & Error Attribution
1. Navigate to **Outcome Feedback**.
2. Show the **Confidence Calibration Status** (`ACTIVE` isotonic calibration with Brier score and ECE when `>= 5` eligible labeled outcomes exist, or `INSUFFICIENT_DATA` before maturity).
3. Submit a real outcome for a decision (e.g., `FAILURE` / `DEFAULTED` with notes *"Unexpected industry layoff"* or *"Inaccurate source income document"*).
4. Navigate to **Error Attribution** to show how TrustChain automatically classifies the root cause (`INCORRECT_SOURCE_INFO`, `MISSING_EVIDENCE`, `CONFIDENCE_OVERESTIMATION`, or `UNEXPECTED_EXTERNAL_EVENT`), distinguishes `CONFIRMED` vs `HYPOTHESIS`, and recommends a concrete policy/verification action.
