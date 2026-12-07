"""Local API security: constant-time Bearer token authentication dependency."""

import hmac

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, get_settings

_bearer_scheme = HTTPBearer(auto_error=False)


def verify_token(provided: str | None, expected: str | None) -> bool:
    """Compare tokens in constant time. Empty/missing values never authenticate."""
    if not provided or not expected:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))


async def require_bearer_auth(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> None:
    """FastAPI dependency: 401 unless `Authorization: Bearer <CORBENIX_API_TOKEN>` matches.

    Settings are resolved per request (not at import time) so tests can override them.
    """
    if credentials is None or not verify_token(
        credentials.credentials, settings.corbenix_api_token
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
