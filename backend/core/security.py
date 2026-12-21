"""Password hashing, JWT creation/verification, and token revocation."""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from threading import Lock

from jose import JWTError, jwt

from backend.core.config import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    ALGORITHM,
    SECRET_KEY,
)


class TokenBlocklist:
    """In-memory revocation store for logged-out JWT IDs with expiry pruning."""

    def __init__(self) -> None:
        self._revoked: dict[str, float] = {}
        self._lock = Lock()

    def revoke(self, jti: str, exp_timestamp: float) -> None:
        with self._lock:
            self._prune_locked()
            self._revoked[jti] = exp_timestamp

    def is_revoked(self, jti: str | None) -> bool:
        if not jti:
            return False
        with self._lock:
            self._prune_locked()
            return jti in self._revoked

    def clear(self) -> None:
        with self._lock:
            self._revoked.clear()

    def _prune_locked(self) -> None:
        now = datetime.now(timezone.utc).timestamp()
        expired = [k for k, exp in self._revoked.items() if exp <= now]
        for key in expired:
            del self._revoked[key]


token_blocklist = TokenBlocklist()


def hash_password(password: str) -> str:
    """Hash a plaintext password using scrypt with a random 16-byte salt."""
    salt = secrets.token_bytes(16)
    password_hash = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=2**14,
        r=8,
        p=1,
    )
    return f"{salt.hex()}${password_hash.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored scrypt hash."""
    try:
        salt_hex, expected_hash = stored_hash.split("$")
        salt = bytes.fromhex(salt_hex)
        actual_hash = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=2**14,
            r=8,
            p=1,
        )
        return hmac.compare_digest(actual_hash.hex(), expected_hash)
    except (ValueError, TypeError):
        return False


def create_access_token(user_id: int, role: str) -> str:
    """Create a signed JWT access token with unique token ID (jti)."""
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user_id),
        "role": role,
        "type": "access",
        "iss": "smartreco-ai",
        "jti": secrets.token_urlsafe(16),
        "iat": now,
        "exp": expires,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError as exc:
        raise ValueError("Invalid or expired authentication token") from exc

    token_type = payload.get("type")
    if token_type is not None and token_type != "access":
        raise ValueError("Invalid authentication token type")

    if not payload.get("sub"):
        raise ValueError("Invalid or expired authentication token")

    if token_blocklist.is_revoked(payload.get("jti")):
        raise ValueError("Authentication token has been revoked")

    return payload
