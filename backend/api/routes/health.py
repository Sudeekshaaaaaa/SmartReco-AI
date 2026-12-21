"""Health and readiness probe routes."""

from datetime import datetime, timezone
import logging

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.database.connection import get_db

logger = logging.getLogger("smartreco")

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    """Verify API availability and live database connectivity."""
    timestamp = datetime.now(timezone.utc).isoformat()
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        logger.error("Database health check failed: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "unhealthy",
                "service": "SmartReco AI Backend",
                "database": "disconnected",
                "timestamp": timestamp,
            },
        )

    return {
        "status": "healthy",
        "service": "SmartReco AI Backend",
        "version": "2.1.0",
        "database": "connected",
        "timestamp": timestamp,
    }
