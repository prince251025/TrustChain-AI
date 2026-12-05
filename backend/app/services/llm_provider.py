from __future__ import annotations

from typing import List, Tuple

import httpx

from app.config import settings
from app.core.logging import logger


def generate_explanation(
    applicant_name: str,
    result: str,
    confidence_score: float,
    confidence_level: str,
    reasoning_factors: List[dict],
    conflicts_count: int,
    missing_count: int,
    mandatory_failures: List[str],
) -> Tuple[str, bool]:
    """
    Generate transparent decision explanation.
    Uses deterministic Python synthesis in DEMO MODE (llm_enhanced=False).
    Only invokes an external LLM if LLM_PROVIDER and LLM_API_KEY are explicitly configured;
    never pretends an external AI API was called when it was not.
    """
    deterministic = _deterministic_explanation(
        applicant_name=applicant_name,
        result=result,
        confidence_score=confidence_score,
        confidence_level=confidence_level,
        reasoning_factors=reasoning_factors,
        conflicts_count=conflicts_count,
        missing_count=missing_count,
        mandatory_failures=mandatory_failures,
    )

    if not settings.llm_enabled:
        return deterministic, False

    if settings.LLM_PROVIDER.lower() == "openai":
        try:
            prompt = (
                f"Summarize this loan audit decision clearly in 3 sentences for a risk reviewer. "
                f"Do not invent facts.\n{deterministic}"
            )
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.LLM_API_KEY}"},
                    json={
                        "model": settings.LLM_MODEL or "gpt-4o-mini",
                        "messages": [{"role": "user", "content": prompt}],
                        "temperature": 0.1,
                    },
                )
                if resp.status_code == 200:
                    text = resp.json()["choices"][0]["message"]["content"].strip()
                    if text:
                        return text, True
        except Exception as exc:
            logger.warning("Optional LLM enhancement skipped due to error: %s", exc.__class__.__name__)

    return deterministic, False


def _deterministic_explanation(
    applicant_name: str,
    result: str,
    confidence_score: float,
    confidence_level: str,
    reasoning_factors: List[dict],
    conflicts_count: int,
    missing_count: int,
    mandatory_failures: List[str],
) -> str:
    top_reasons = "; ".join(f["title"] for f in reasoning_factors[:3]) if reasoning_factors else "Standard underwriting criteria evaluated"
    if result == "APPROVE":
        return (
            f"Decision APPROVE issued for {applicant_name} with {confidence_score:.1f}% ({confidence_level}) "
            f"evidence confidence. All mandatory lending policies passed with zero unresolved critical conflicts. "
            f"Key drivers: {top_reasons}."
        )
    if result == "REJECT":
        failures = ", ".join(mandatory_failures) if mandatory_failures else "credit/affordability policy breach"
        return (
            f"Decision REJECT issued for {applicant_name} with {confidence_score:.1f}% ({confidence_level}) "
            f"evidence confidence due to mandatory policy failure(s): {failures}. "
            f"Key drivers: {top_reasons}."
        )
    return (
        f"Decision NEEDS_REVIEW issued for {applicant_name} with {confidence_score:.1f}% ({confidence_level}) "
        f"evidence confidence. Detected {conflicts_count} conflict(s) and {missing_count} missing evidence gap(s) "
        f"that prevent safe automated approval. Key drivers: {top_reasons}."
    )
