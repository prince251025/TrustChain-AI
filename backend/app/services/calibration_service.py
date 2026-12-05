from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sklearn.isotonic import IsotonicRegression
from sqlalchemy.orm import Session

from app.config import settings
from app.models.decision import Decision
from app.models.feedback import CalibrationVersion
from app.models.outcome import Outcome


def _compute_reliability_bins(confidences_0_1: List[float], outcomes_0_1: List[int]) -> Tuple[List[Dict[str, Any]], float]:
    """Compute 5 reliability diagram bins and Expected Calibration Error (ECE)."""
    edges = [(0.0, 0.2), (0.2, 0.4), (0.4, 0.6), (0.6, 0.8), (0.8, 1.01)]
    bins: List[Dict[str, Any]] = []
    n = len(confidences_0_1)
    ece = 0.0

    for idx, (low, high) in enumerate(edges):
        indices = [i for i, c in enumerate(confidences_0_1) if low <= c < high]
        count = len(indices)
        label = f"{int(low*100)}-{min(100, int(high*100))}%"
        if count > 0:
            avg_conf = float(np.mean([confidences_0_1[i] for i in indices]))
            emp_acc = float(np.mean([outcomes_0_1[i] for i in indices]))
            ece += (count / n) * abs(emp_acc - avg_conf)
            bins.append(
                {
                    "bin": label,
                    "count": count,
                    "avg_predicted_confidence": round(avg_conf * 100.0, 2),
                    "observed_accuracy": round(emp_acc * 100.0, 2),
                    "gap": round(abs(emp_acc - avg_conf) * 100.0, 2),
                }
            )
        else:
            bins.append(
                {
                    "bin": label,
                    "count": 0,
                    "avg_predicted_confidence": None,
                    "observed_accuracy": None,
                    "gap": None,
                }
            )
    return bins, round(ece, 4)


def get_active_calibration(db: Session) -> Optional[CalibrationVersion]:
    return (
        db.query(CalibrationVersion)
        .filter(CalibrationVersion.status == "ACTIVE")
        .order_by(CalibrationVersion.activated_at.desc())
        .first()
    )


def apply_calibration_to_score(raw_score: float, active_cal: Optional[CalibrationVersion]) -> Tuple[Optional[float], str]:
    """
    If an ACTIVE calibration version exists with sufficient samples, apply piecewise/isotonic
    calibration; otherwise explicitly report INSUFFICIENT_DATA.
    """
    if active_cal is None or active_cal.status != "ACTIVE":
        return None, "INSUFFICIENT_DATA"

    params = active_cal.calibration_params_json or {}
    x_pts = params.get("x_thresholds")
    y_pts = params.get("y_thresholds")
    if x_pts and y_pts and len(x_pts) >= 2:
        p = max(0.0, min(1.0, raw_score / 100.0))
        calibrated_p = float(np.interp(p, x_pts, y_pts))
        return round(max(5.0, min(98.0, calibrated_p * 100.0)), 2), "CALIBRATION_ACTIVE"

    return None, "INSUFFICIENT_DATA"


def recalculate_calibration(db: Session, min_samples: Optional[int] = None) -> CalibrationVersion:
    """
    Recompute Brier score, ECE, reliability diagram, and versioned calibration parameters
    from eligible matured labeled outcomes. Preserves prior CalibrationVersion records.
    """
    required_n = min_samples or settings.CALIBRATION_MIN_SAMPLES

    rows = (
        db.query(Outcome, Decision)
        .join(Decision, Outcome.decision_id == Decision.id)
        .filter(
            Outcome.eligible_for_learning.is_(True),
            Outcome.prediction_correct.isnot(None),
        )
        .order_by(Outcome.created_at.asc())
        .all()
    )

    existing_count = db.query(CalibrationVersion).count()
    next_tag = f"cal-v1.{existing_count}.0"

    n = len(rows)
    if n < required_n:
        # Mark any previously active version archived? No, keep insufficient snapshot if none active
        snapshot = CalibrationVersion(
            version_tag=next_tag,
            sample_count=n,
            brier_score=None,
            expected_calibration_error=None,
            accuracy=round(sum(1 for o, _ in rows if o.prediction_correct) / n, 4) if n > 0 else None,
            reliability_bins_json=[],
            calibration_params_json={"required_min_samples": required_n},
            status="INSUFFICIENT_DATA",
            notes=f"Calibration data insufficient ({n}/{required_n} eligible labeled outcomes).",
            activated_at=datetime.now(timezone.utc),
        )
        db.add(snapshot)
        db.commit()
        db.refresh(snapshot)
        return snapshot

    confidences = [max(0.01, min(0.99, float(d.confidence_score) / 100.0)) for _, d in rows]
    correctness = [1 if o.prediction_correct else 0 for o, _ in rows]

    brier = round(float(np.mean([(c - y) ** 2 for c, y in zip(confidences, correctness)])), 4)
    accuracy = round(float(np.mean(correctness)), 4)
    bins, ece = _compute_reliability_bins(confidences, correctness)

    # Fit isotonic regression calibration curve (non-decreasing mapping from raw confidence to empirical correctness)
    iso = IsotonicRegression(y_min=0.05, y_max=0.98, out_of_bounds="clip")
    iso.fit(np.array(confidences), np.array(correctness, dtype=float))

    # Archive existing ACTIVE versions instead of overwriting history
    for prev in db.query(CalibrationVersion).filter(CalibrationVersion.status == "ACTIVE").all():
        prev.status = "ARCHIVED"

    new_version = CalibrationVersion(
        version_tag=next_tag,
        sample_count=n,
        brier_score=brier,
        expected_calibration_error=ece,
        accuracy=accuracy,
        reliability_bins_json=bins,
        calibration_params_json={
            "method": "isotonic_regression",
            "required_min_samples": required_n,
            "x_thresholds": [round(float(x), 4) for x in iso.X_thresholds_],
            "y_thresholds": [round(float(y), 4) for y in iso.y_thresholds_],
        },
        status="ACTIVE",
        notes=f"Activated isotonic calibration from {n} eligible labeled outcomes (Brier={brier}, ECE={ece}).",
        activated_at=datetime.now(timezone.utc),
    )
    db.add(new_version)
    db.commit()
    db.refresh(new_version)
    return new_version
