import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import NamedTuple

import bcrypt
import jwt

from .config import get_settings

_ALGORITHM = "HS256"


class TokenData(NamedTuple):
    user_id: int
    issued_at: int


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    encoded = password.encode()
    # bcrypt 5 отклоняет пароли длиннее 72 байт, такие пароли мы не регистрируем.
    if len(encoded) > 72:
        return False
    return bcrypt.checkpw(encoded, password_hash.encode())


@lru_cache
def _dummy_hash() -> str:
    return hash_password(secrets.token_urlsafe(16))


def burn_password_check(password: str) -> None:
    """Выравнивает время ответа, чтобы по нему нельзя было узнать, есть ли такая почта."""
    verify_password(password, _dummy_hash())


def create_token(user_id: int) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload = {"sub": str(user_id), "iat": now, "exp": now + timedelta(hours=settings.jwt_ttl_hours)}
    return jwt.encode(payload, settings.jwt_secret, algorithm=_ALGORITHM)


def read_token(token: str) -> TokenData | None:
    try:
        payload = jwt.decode(token, get_settings().jwt_secret, algorithms=[_ALGORITHM])
        return TokenData(int(payload["sub"]), int(payload["iat"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def new_reset_token() -> str:
    return secrets.token_urlsafe(32)


def hash_reset_token(token: str) -> str:
    """В базе хранится только хеш: утечка базы не должна давать рабочие ссылки."""
    return hashlib.sha256(token.encode()).hexdigest()
