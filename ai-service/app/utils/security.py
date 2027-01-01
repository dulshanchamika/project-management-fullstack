from datetime import datetime, timezone
from typing import Optional

from fastapi import Header, HTTPException, status

from app.utils.config import get_settings


def verify_service_key(x_ai_service_key: Optional[str] = Header(default=None)) -> None:
    """Enforce X-AI-Service-Key when AI_SERVICE_API_KEY is configured."""
    settings = get_settings()
    expected = settings.ai_service_api_key.strip()
    if expected and x_ai_service_key != expected:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-AI-Service-Key header",
        )


def parse_iso_datetime(value: Optional[str]) -> Optional[datetime]:
    """Parse ISO-8601 date/datetime strings into timezone-aware UTC datetimes."""
    if not value:
        return None
    try:
        normalized = value.replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def utc_now() -> datetime:
    return datetime.now(timezone.utc)
