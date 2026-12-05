from __future__ import annotations

import io
import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import fitz  # PyMuPDF
import pandas as pd

from app.core.logging import logger


def _parse_number(raw: str) -> Optional[float]:
    cleaned = re.sub(r"[^\d.]", "", str(raw))
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _parse_date_string(raw: str) -> Optional[datetime]:
    candidates = [
        "%Y-%m-%d",
        "%d-%m-%Y",
        "%d/%m/%Y",
        "%Y/%m/%d",
        "%b %d, %Y",
        "%B %d, %Y",
        "%Y-%m",
    ]
    text = raw.strip()
    for fmt in candidates:
        try:
            dt = datetime.strptime(text, fmt)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def _extract_facts_from_text(text: str) -> Tuple[List[Dict[str, Any]], Optional[datetime]]:
    """Extract normalized financial, credit, employment, and date facts from unstructured text."""
    facts: List[Dict[str, Any]] = []
    doc_date: Optional[datetime] = None

    patterns = [
        (
            "monthly_income",
            r"(?:net\s+salary|monthly\s+salary|salary\s+credit|monthly\s+income|gross\s+salary|payroll\s+credit|income)\s*[:=\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)",
            "INR",
        ),
        (
            "credit_score",
            r"(?:credit\s+score|cibil\s+score|bureau\s+score|score)\s*[:=\-]?\s*(\d{3})",
            "POINTS",
        ),
        (
            "existing_debt",
            r"(?:existing\s+(?:debt|loan|loans)|active\s+loan\s+balance|outstanding\s+debt|total\s+liabilities)\s*[:=\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)",
            "INR",
        ),
        (
            "employment_duration_months",
            r"(?:employment\s+duration|tenure|experience|months\s+employed)\s*[:=\-]?\s*(\d+)\s*(?:months|mos)?",
            "MONTHS",
        ),
    ]

    for key, pattern, unit in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            val = _parse_number(match.group(1))
            if val is not None:
                if key == "credit_score" and not (300 <= val <= 900):
                    continue
                facts.append(
                    {
                        "key": key,
                        "value": int(val) if key in ("credit_score", "employment_duration_months") else round(val, 2),
                        "unit": unit,
                        "raw_text": match.group(0).strip(),
                        "fact_type": "OBSERVED",
                        "confidence": 0.88,
                    }
                )

    # Repayment status extraction
    rep_match = re.search(
        r"(?:repayment\s+status|repayment\s+history|payment\s+history)\s*[:=\-]?\s*(SUCCESSFUL|ON[\s_-]*TIME|GOOD|LATE|DELINQUENT|DEFAULTED|NONE)",
        text,
        flags=re.IGNORECASE,
    )
    if rep_match:
        raw_status = rep_match.group(1).upper().replace("-", "_").replace(" ", "_")
        normalized = "SUCCESSFUL" if raw_status in {"SUCCESSFUL", "ON_TIME", "GOOD"} else raw_status
        facts.append(
            {
                "key": "repayment_status",
                "value": normalized,
                "unit": None,
                "raw_text": rep_match.group(0).strip(),
                "fact_type": "OBSERVED",
                "confidence": 0.86,
            }
        )

    # Document date extraction
    date_match = re.search(
        r"(?:document\s+date|statement\s+date|issue\s+date|date)\s*[:=\-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[-/]\d{2}[-/]\d{4}|[A-Za-z]{3,9}\s+\d{1,2},\s+\d{4})",
        text,
        flags=re.IGNORECASE,
    )
    if date_match:
        parsed_dt = _parse_date_string(date_match.group(1))
        if parsed_dt:
            doc_date = parsed_dt
            facts.append(
                {
                    "key": "document_date",
                    "value": parsed_dt.date().isoformat(),
                    "unit": "ISO_DATE",
                    "raw_text": date_match.group(0).strip(),
                    "fact_type": "OBSERVED",
                    "confidence": 0.9,
                }
            )

    # Identity / employer presence
    emp_match = re.search(r"(?:employer|company|organization)\s*[:=\-]?\s*([A-Za-z0-9 &.,'-]{2,60})", text, flags=re.IGNORECASE)
    if emp_match:
        facts.append(
            {
                "key": "employer_name",
                "value": emp_match.group(1).strip().splitlines()[0],
                "unit": None,
                "raw_text": emp_match.group(0).strip(),
                "fact_type": "OBSERVED",
                "confidence": 0.84,
            }
        )

    return facts, doc_date


def _extract_from_dataframe(df: pd.DataFrame) -> Tuple[List[Dict[str, Any]], Optional[datetime], str]:
    facts: List[Dict[str, Any]] = []
    doc_date: Optional[datetime] = None

    if df.empty:
        return facts, doc_date, "Empty tabular document"

    cols_lower = {str(c).strip().lower(): c for c in df.columns}
    summary_parts: List[str] = [f"Rows: {len(df)}, Columns: {list(df.columns)}"]

    # Check for bank statement style columns (description / category / amount / credit)
    for col_key in ["salary_credit", "monthly_income", "income", "net_salary", "credit_amount", "salary"]:
        if col_key in cols_lower:
            series = pd.to_numeric(df[cols_lower[col_key]], errors="coerce").dropna()
            if not series.empty:
                avg_val = round(float(series.mean()), 2)
                facts.append(
                    {
                        "key": "monthly_income",
                        "value": avg_val,
                        "unit": "INR",
                        "raw_text": f"Column '{cols_lower[col_key]}' mean={avg_val}",
                        "fact_type": "OBSERVED",
                        "confidence": 0.92,
                    }
                )
                break

    # If bank transaction table has description + amount/credit
    if not any(f["key"] == "monthly_income" for f in facts):
        desc_col = next((cols_lower[k] for k in ["description", "narration", "category", "type"] if k in cols_lower), None)
        amt_col = next((cols_lower[k] for k in ["credit", "amount", "deposit"] if k in cols_lower), None)
        if desc_col and amt_col:
            salary_rows = df[df[desc_col].astype(str).str.contains("salary|payroll", case=False, na=False)]
            if not salary_rows.empty:
                vals = pd.to_numeric(salary_rows[amt_col], errors="coerce").dropna()
                if not vals.empty:
                    avg_sal = round(float(vals.mean()), 2)
                    facts.append(
                        {
                            "key": "monthly_income",
                            "value": avg_sal,
                            "unit": "INR",
                            "raw_text": f"Salary rows average in '{amt_col}' = {avg_sal}",
                            "fact_type": "OBSERVED",
                            "confidence": 0.91,
                        }
                    )

    for debt_key in ["existing_debt", "active_loan", "outstanding_debt", "loan_balance"]:
        if debt_key in cols_lower:
            series = pd.to_numeric(df[cols_lower[debt_key]], errors="coerce").dropna()
            if not series.empty:
                total_debt = round(float(series.sum()), 2)
                facts.append(
                    {
                        "key": "existing_debt",
                        "value": total_debt,
                        "unit": "INR",
                        "raw_text": f"Column '{cols_lower[debt_key]}' sum={total_debt}",
                        "fact_type": "OBSERVED",
                        "confidence": 0.9,
                    }
                )
                break

    for score_key in ["credit_score", "cibil_score", "score"]:
        if score_key in cols_lower:
            series = pd.to_numeric(df[cols_lower[score_key]], errors="coerce").dropna()
            if not series.empty:
                score_val = int(series.iloc[-1])
                if 300 <= score_val <= 900:
                    facts.append(
                        {
                            "key": "credit_score",
                            "value": score_val,
                            "unit": "POINTS",
                            "raw_text": f"Column '{cols_lower[score_key]}' = {score_val}",
                            "fact_type": "OBSERVED",
                            "confidence": 0.93,
                        }
                    )
                    break

    for date_key in ["date", "statement_date", "document_date", "transaction_date"]:
        if date_key in cols_lower:
            date_vals = df[cols_lower[date_key]].dropna().astype(str).tolist()
            for dv in reversed(date_vals):
                parsed = _parse_date_string(dv)
                if parsed:
                    doc_date = parsed
                    facts.append(
                        {
                            "key": "document_date",
                            "value": parsed.date().isoformat(),
                            "unit": "ISO_DATE",
                            "raw_text": f"Latest date in '{cols_lower[date_key]}': {dv}",
                            "fact_type": "OBSERVED",
                            "confidence": 0.89,
                        }
                    )
                    break
            if doc_date:
                break

    # Fallback: scan flattened text of dataframe if key/value columns
    if not facts:
        flat_text = "\n".join(" ".join(map(str, row)) for row in df.head(50).itertuples(index=False))
        txt_facts, txt_dt = _extract_facts_from_text(flat_text)
        facts.extend(txt_facts)
        if not doc_date and txt_dt:
            doc_date = txt_dt

    return facts, doc_date, "; ".join(summary_parts)


def parse_document(filename: str, content_bytes: bytes) -> Dict[str, Any]:
    """
    Parse PDF, CSV, XLSX, JSON, or TXT safely.
    Returns extracted facts, raw/normalized summaries, extraction confidence, and metadata.
    Never raises unhandled exceptions on malformed documents; marks parse errors gracefully.
    """
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ".txt"
    facts: List[Dict[str, Any]] = []
    doc_date: Optional[datetime] = None
    raw_summary = ""
    parse_error: Optional[str] = None
    page_count: Optional[int] = None

    try:
        if ext == ".pdf":
            with fitz.open(stream=content_bytes, filetype="pdf") as pdf:
                page_count = len(pdf)
                text = "\n".join(page.get_text("text") for page in pdf)
            raw_summary = text.strip()[:600]
            facts, doc_date = _extract_facts_from_text(text)

        elif ext == ".csv":
            df = pd.read_csv(io.BytesIO(content_bytes))
            facts, doc_date, raw_summary = _extract_from_dataframe(df)

        elif ext == ".xlsx":
            df = pd.read_excel(io.BytesIO(content_bytes), engine="openpyxl")
            facts, doc_date, raw_summary = _extract_from_dataframe(df)

        elif ext == ".json":
            data = json.loads(content_bytes.decode("utf-8"))
            raw_summary = json.dumps(data, ensure_ascii=False)[:600]
            if isinstance(data, dict):
                key_map = {
                    "monthly_income": ("monthly_income", "INR"),
                    "salary": ("monthly_income", "INR"),
                    "salary_credit": ("monthly_income", "INR"),
                    "credit_score": ("credit_score", "POINTS"),
                    "cibil_score": ("credit_score", "POINTS"),
                    "existing_debt": ("existing_debt", "INR"),
                    "active_loans": ("existing_debt", "INR"),
                    "employment_duration_months": ("employment_duration_months", "MONTHS"),
                    "repayment_status": ("repayment_status", None),
                    "employer": ("employer_name", None),
                }
                for raw_k, val in data.items():
                    lk = str(raw_k).strip().lower()
                    if lk in key_map:
                        norm_k, unit = key_map[lk]
                        facts.append(
                            {
                                "key": norm_k,
                                "value": val,
                                "unit": unit,
                                "raw_text": f"{raw_k}: {val}",
                                "fact_type": "OBSERVED",
                                "confidence": 0.94,
                            }
                        )
                    elif lk in {"document_date", "report_date", "date", "statement_date"} and isinstance(val, str):
                        parsed = _parse_date_string(val)
                        if parsed:
                            doc_date = parsed
                            facts.append(
                                {
                                    "key": "document_date",
                                    "value": parsed.date().isoformat(),
                                    "unit": "ISO_DATE",
                                    "raw_text": f"{raw_k}: {val}",
                                    "fact_type": "OBSERVED",
                                    "confidence": 0.94,
                                }
                            )
            if not facts:
                facts, doc_date = _extract_facts_from_text(json.dumps(data))

        else:  # .txt
            text = content_bytes.decode("utf-8", errors="replace")
            raw_summary = text.strip()[:600]
            facts, doc_date = _extract_facts_from_text(text)

    except Exception as exc:
        logger.warning("Document parse warning for %s: %s", filename, exc)
        parse_error = f"Malformed or unreadable {ext.upper()} content: {exc.__class__.__name__}"

    extraction_confidence = 0.0
    if parse_error:
        extraction_confidence = 0.15
    elif facts:
        extraction_confidence = round(sum(float(f.get("confidence", 0.8)) for f in facts) / len(facts), 3)
    else:
        extraction_confidence = 0.45

    normalized_summary = (
        "; ".join(f"{f['key']}={f['value']}{' ' + f['unit'] if f.get('unit') else ''}" for f in facts)
        if facts
        else "No structured loan facts extracted"
    )

    return {
        "facts": facts,
        "document_date": doc_date,
        "original_value_summary": raw_summary or f"Uploaded {ext.upper()} file ({len(content_bytes)} bytes)",
        "normalized_value_summary": normalized_summary,
        "extraction_confidence": extraction_confidence,
        "parse_error": parse_error,
        "metadata": {
            "extension": ext,
            "page_count": page_count,
            "facts_extracted_count": len(facts),
            "parse_status": "FAILED" if parse_error else ("PARSED" if facts else "PARSED_NO_FACTS"),
        },
    }
