import hmac
import logging

from fastapi import Depends, Header, HTTPException, status

from .config import Settings, get_settings

log = logging.getLogger(__name__)


def require_service_key(
    x_service_key: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> None:
    """Only the ClaimLens gateway may call this service. It sends a shared secret header."""
    expected = settings.service_api_key
    if not expected:
        if settings.is_production:
            raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "SERVICE_API_KEY is not configured")
        return  # local development without a key
    if not x_service_key or not hmac.compare_digest(x_service_key, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid service key")
