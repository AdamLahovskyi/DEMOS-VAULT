from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from jwt import InvalidTokenError
from pwdlib import PasswordHash

from app.core.config import settings

password_hasher = PasswordHash.recommended()
ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return password_hasher.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against its stored hash."""
    return password_hasher.verify(plain_password, hashed_password)


def create_access_token(user_id: UUID, expires_delta: timedelta | None = None) -> str:
    """Create a signed JWT access token for a user."""
    expire = datetime.now(UTC) + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    payload = {
        "sub": str(user_id),
        "type": "access",
        "exp": expire,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def decode_access_token(token: str) -> UUID | None:
    """Decode and validate an access token, returning the user UUID if valid."""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except InvalidTokenError:
        return None

    if payload.get("type") != "access":
        return None

    sub = payload.get("sub")
    if not isinstance(sub, str):
        return None

    try:
        return UUID(sub)
    except ValueError:
        return None


def create_stream_token(
    user_id: UUID,
    track_id: UUID,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a short-lived token scoped to streaming a single private track."""
    expire = datetime.now(UTC) + (expires_delta or timedelta(minutes=15))
    payload = {
        "sub": str(user_id),
        "track_id": str(track_id),
        "type": "stream",
        "exp": expire,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def decode_stream_token(token: str, expected_track_id: UUID) -> UUID | None:
    """Validate a track-scoped stream token, returning the owner UUID if valid."""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except InvalidTokenError:
        return None

    if payload.get("type") != "stream":
        return None

    if payload.get("track_id") != str(expected_track_id):
        return None

    sub = payload.get("sub")
    if not isinstance(sub, str):
        return None

    try:
        return UUID(sub)
    except ValueError:
        return None
