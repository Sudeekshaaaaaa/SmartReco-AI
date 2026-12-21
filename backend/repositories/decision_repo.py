"""User-scoped data-access repository for SmartReco Decision Twin reports."""

import math

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from backend.models.decision_report import DecisionReport


def create_report(
    db: Session,
    *,
    user_id: int,
    product_id: int | None,
    replacement_product_id: int | None,
    requirements_json: str,
    report_json: str,
    suitability_score: float,
    risk_level: str,
    outcome: str,
) -> DecisionReport:
    """Persist a new decision report owned by user_id."""
    report = DecisionReport(
        user_id=user_id,
        product_id=product_id,
        replacement_product_id=replacement_product_id,
        requirements_json=requirements_json,
        report_json=report_json,
        suitability_score=round(float(suitability_score), 2),
        risk_level=risk_level,
        outcome=outcome,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


def list_reports_by_user(
    db: Session,
    *,
    user_id: int,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[DecisionReport], int, int]:
    """List decision reports belonging strictly to user_id, newest first."""
    base_stmt = select(DecisionReport).where(DecisionReport.user_id == user_id)
    total = db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (max(1, page) - 1) * page_size
    stmt = (
        base_stmt.order_by(DecisionReport.created_at.desc(), DecisionReport.id.desc())
        .offset(offset)
        .limit(page_size)
    )
    items = list(db.scalars(stmt).all())
    return items, total, total_pages


def get_report_for_user(
    db: Session,
    *,
    report_id: int,
    user_id: int,
) -> DecisionReport | None:
    """Fetch a single decision report only if owned by user_id."""
    stmt = select(DecisionReport).where(
        DecisionReport.id == report_id,
        DecisionReport.user_id == user_id,
    )
    return db.scalar(stmt)


def delete_report_for_user(
    db: Session,
    *,
    report_id: int,
    user_id: int,
) -> bool:
    """Delete a single decision report owned by user_id. Returns True if deleted."""
    report = get_report_for_user(db, report_id=report_id, user_id=user_id)
    if report is None:
        return False
    db.delete(report)
    db.commit()
    return True


def delete_all_reports_for_user(
    db: Session,
    *,
    user_id: int,
) -> int:
    """Delete all decision reports owned by user_id. Returns deleted row count."""
    result = db.execute(
        delete(DecisionReport).where(DecisionReport.user_id == user_id)
    )
    db.commit()
    return int(result.rowcount or 0)
