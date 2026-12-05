from __future__ import annotations

from typing import Any, Dict, List

import networkx as nx
from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.conflict import Conflict
from app.models.decision import Decision
from app.models.evidence import EvidenceItem
from app.models.outcome import Outcome


def build_decision_evidence_graph(db: Session, decision_id: str) -> Dict[str, Any]:
    """
    Build a real NetworkX directed graph from stored records for a decision,
    returning React Flow compatible nodes and edges with hierarchical layout positions.
    """
    decision = db.query(Decision).filter(Decision.id == decision_id).first()
    if not decision:
        return {"nodes": [], "edges": [], "stats": {}}

    application = db.query(Application).filter(Application.id == decision.application_id).first()
    evidence_items = (
        db.query(EvidenceItem)
        .filter(EvidenceItem.application_id == decision.application_id)
        .all()
    )
    conflicts = (
        db.query(Conflict)
        .filter(Conflict.decision_id == decision.id)
        .all()
    )
    outcomes = (
        db.query(Outcome)
        .filter(Outcome.decision_id == decision.id)
        .order_by(Outcome.created_at.desc())
        .all()
    )

    G = nx.DiGraph()

    # Column X coordinates by semantic layer
    COL_APPLICANT = 40
    COL_APPLICATION = 290
    COL_SOURCE = 560
    COL_EVIDENCE = 830
    COL_FACT = 1110
    COL_CONFLICT_POLICY = 1390
    COL_DECISION = 1690
    COL_OUTCOME = 1970

    def add_node(node_id: str, node_type: str, label: str, x: int, y: int, data: Dict[str, Any]):
        G.add_node(
            node_id,
            node_type=node_type,
            label=label,
            position={"x": x, "y": y},
            data={"nodeType": node_type, "label": label, **data},
        )

    def add_edge(src: str, tgt: str, edge_type: str, label: str, highlight: str = "normal"):
        edge_id = f"{src}->{tgt}:{edge_type}"
        G.add_edge(
            src,
            tgt,
            id=edge_id,
            edge_type=edge_type,
            label=label,
            highlight=highlight,
        )

    applicant_nid = f"applicant:{application.id}"
    app_nid = f"application:{application.id}"
    decision_nid = f"decision:{decision.id}"

    add_node(
        applicant_nid,
        "Applicant",
        application.applicant_name,
        COL_APPLICANT,
        240,
        {
            "subtitle": f"Credit {application.credit_score} | Income ₹{application.monthly_income:,.0f}",
            "employment_type": application.employment_type,
            "credit_score": application.credit_score,
            "monthly_income": application.monthly_income,
        },
    )
    add_node(
        app_nid,
        "Application",
        application.application_code,
        COL_APPLICATION,
        240,
        {
            "subtitle": f"Requested ₹{application.requested_amount:,.0f}",
            "requested_amount": application.requested_amount,
            "existing_debt": application.existing_debt,
            "status": application.status,
        },
    )
    add_edge(applicant_nid, app_nid, "PROVIDED_BY", "SUBMITTED")

    # Evidence, Sources, and Extracted Facts
    fact_y = 40
    ev_y = 40
    fact_node_lookup: Dict[str, List[str]] = {}

    for idx, ev in enumerate(evidence_items):
        src_nid = f"source:{ev.id}"
        ev_nid = f"evidence:{ev.id}"

        add_node(
            src_nid,
            "Source",
            ev.source_name,
            COL_SOURCE,
            ev_y,
            {
                "subtitle": ev.source_type,
                "file_name": ev.file_name,
                "sha256": ev.file_hash_sha256,
                "upload_timestamp": ev.upload_timestamp.isoformat() if ev.upload_timestamp else None,
            },
        )
        add_node(
            ev_nid,
            "Evidence",
            f"{ev.category} ({ev.verification_status})",
            COL_EVIDENCE,
            ev_y,
            {
                "subtitle": f"Reliability {ev.reliability_score*100:.0f}% | {ev.fact_type}",
                "category": ev.category,
                "reliability_score": ev.reliability_score,
                "extraction_confidence": ev.extraction_confidence,
                "verification_status": ev.verification_status,
                "fact_type": ev.fact_type,
                "file_hash_sha256": ev.file_hash_sha256,
                "summary": ev.normalized_value_summary,
                "breakdown": ev.reliability_breakdown_json,
            },
        )

        add_edge(app_nid, ev_nid, "DERIVED_FROM", "ATTACHED_EVIDENCE")
        add_edge(ev_nid, src_nid, "PROVIDED_BY", "PROVIDED_BY")
        if ev.verification_status in {"VALIDATED", "INDEPENDENTLY_VERIFIED"}:
            add_edge(src_nid, ev_nid, "VERIFIED_BY", ev.verification_status, "supporting")

        facts = ev.extracted_facts_json or []
        if not facts:
            ev_y += 130
        for f_idx, fact in enumerate(facts[:3]):
            fact_nid = f"fact:{ev.id}:{f_idx}"
            fkey = fact.get("key", "fact")
            fval = fact.get("value", "")
            add_node(
                fact_nid,
                "ExtractedFact",
                f"{fkey}: {fval}",
                COL_FACT,
                fact_y,
                {
                    "subtitle": f"{fact.get('fact_type', 'OBSERVED')} ({float(fact.get('confidence', 0.8))*100:.0f}%)",
                    "key": fkey,
                    "value": fval,
                    "unit": fact.get("unit"),
                    "raw_text": fact.get("raw_text"),
                    "source_name": ev.source_name,
                },
            )
            add_edge(fact_nid, ev_nid, "DERIVED_FROM", "DERIVED_FROM")
            add_edge(
                fact_nid,
                decision_nid,
                "SUPPORTS",
                "SUPPORTS",
                "supporting" if ev.reliability_score >= 0.6 else "normal",
            )
            fact_node_lookup.setdefault(ev.id, []).append(fact_nid)
            fact_y += 105
        ev_y = max(ev_y + 130, fact_y)

    # Conflicts
    cp_y = 40
    for c in conflicts:
        c_nid = f"conflict:{c.id}"
        add_node(
            c_nid,
            "Conflict",
            c.title,
            COL_CONFLICT_POLICY,
            cp_y,
            {
                "subtitle": f"{c.severity} | {c.conflict_category}",
                "severity": c.severity,
                "category": c.conflict_category,
                "explanation": c.explanation,
                "resolution_status": c.resolution_status,
                "recommended_action": c.recommended_action,
            },
        )
        ev_ids = c.evidence_ids_json or []
        for idx_e, eid in enumerate(ev_ids):
            ev_nid = f"evidence:{eid}"
            if G.has_node(ev_nid):
                add_edge(ev_nid, c_nid, "CONTRADICTS", "CONTRADICTS", "conflict")
            if idx_e == 0 and len(ev_ids) >= 2:
                other_nid = f"evidence:{ev_ids[1]}"
                if G.has_node(ev_nid) and G.has_node(other_nid):
                    add_edge(ev_nid, other_nid, "CONTRADICTS", "CONFLICTS_WITH", "conflict")
        add_edge(c_nid, decision_nid, "AFFECTED", f"AFFECTED ({c.severity})", "conflict")
        cp_y += 130

    # Policies
    for p in decision.policy_evaluations_json or []:
        p_nid = f"policy:{p.get('policy_code')}"
        p_res = p.get("result", "NOT_EVALUATED")
        add_node(
            p_nid,
            "Policy",
            f"{p.get('policy_code')}: {p.get('name')}",
            COL_CONFLICT_POLICY,
            cp_y,
            {
                "subtitle": f"{p_res} ({p.get('severity')})",
                "result": p_res,
                "severity": p.get("severity"),
                "condition": p.get("condition"),
                "explanation": p.get("explanation"),
            },
        )
        add_edge(
            app_nid,
            p_nid,
            "EVALUATED_BY",
            "EVALUATED_BY",
            "conflict" if p_res == "FAIL" else "supporting",
        )
        add_edge(
            p_nid,
            decision_nid,
            "RESULTED_IN",
            p_res,
            "conflict" if p_res == "FAIL" else "supporting",
        )
        cp_y += 115

    # Decision Node
    mid_y = max(220, cp_y // 2)
    add_node(
        decision_nid,
        "Decision",
        f"Decision: {decision.result}",
        COL_DECISION,
        mid_y,
        {
            "subtitle": f"Confidence {decision.confidence_score:.1f}% ({decision.confidence_level})",
            "result": decision.result,
            "confidence_score": decision.confidence_score,
            "confidence_level": decision.confidence_level,
            "calibration_status": decision.calibration_status,
            "explanation": decision.explanation,
            "model_version": decision.model_version,
        },
    )

    # Outcomes
    out_y = mid_y - 40
    for out in outcomes:
        out_nid = f"outcome:{out.id}"
        add_node(
            out_nid,
            "Outcome",
            f"Outcome: {out.actual_outcome}",
            COL_OUTCOME,
            out_y,
            {
                "subtitle": f"Repayment: {out.repayment_status} | Correct: {out.prediction_correct}",
                "actual_outcome": out.actual_outcome,
                "repayment_status": out.repayment_status,
                "financial_loss": out.financial_loss,
                "prediction_correct": out.prediction_correct,
                "feedback_notes": out.feedback_notes,
            },
        )
        add_edge(
            decision_nid,
            out_nid,
            "RESULTED_IN",
            "OBSERVED_OUTCOME",
            "supporting" if out.prediction_correct else "conflict",
        )
        out_y += 130

    nodes = [
        {
            "id": nid,
            "type": attrs["node_type"],
            "position": attrs["position"],
            "data": attrs["data"],
        }
        for nid, attrs in G.nodes(data=True)
    ]
    edges = [
        {
            "id": attrs["id"],
            "source": u,
            "target": v,
            "type": "smoothstep",
            "label": attrs["label"],
            "data": {"edgeType": attrs["edge_type"], "highlight": attrs["highlight"]},
        }
        for u, v, attrs in G.edges(data=True)
    ]

    return {
        "decision_id": decision.id,
        "application_code": application.application_code,
        "nodes": nodes,
        "edges": edges,
        "stats": {
            "total_nodes": G.number_of_nodes(),
            "total_edges": G.number_of_edges(),
            "node_types": sorted({attrs["node_type"] for _, attrs in G.nodes(data=True)}),
            "edge_types": sorted({attrs["edge_type"] for _, _, attrs in G.edges(data=True)}),
        },
    }
