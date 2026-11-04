from datetime import timedelta
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .llm import LLM, LLMError, get_llm
from .models import Assessment, ChatMessage, Recommendation, User, as_utc, utcnow
from .security import read_token

DB = Annotated[Session, Depends(get_db)]
LLMDep = Annotated[LLM, Depends(get_llm)]

LLM_ERROR_STATUS = {
    "llm_not_configured": status.HTTP_503_SERVICE_UNAVAILABLE,
    "llm_busy": status.HTTP_503_SERVICE_UNAVAILABLE,
    "llm_unavailable": status.HTTP_502_BAD_GATEWAY,
    "llm_refusal": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "llm_bad_output": status.HTTP_502_BAD_GATEWAY,
}


def llm_http_error(error: LLMError) -> HTTPException:
    return HTTPException(LLM_ERROR_STATUS.get(error.code, 502), detail=error.code)


def get_current_user(db: DB, authorization: Annotated[str | None, Header()] = None) -> User:
    scheme, _, token = (authorization or "").partition(" ")
    data = read_token(token) if scheme.lower() == "bearer" and token else None
    user = db.get(User, data.user_id) if data else None
    if user is None or (
        user.password_changed_at
        and data.issued_at < int(as_utc(user.password_changed_at).timestamp())
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="not_authenticated")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_consented_user(user: CurrentUser) -> User:
    """Данные пользователя уходят во внешний API только после его согласия."""
    if user.consent_at is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="consent_required")
    return user


ConsentedUser = Annotated[User, Depends(get_consented_user)]


def get_admin(user: CurrentUser) -> User:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="admin_only")
    return user


AdminUser = Annotated[User, Depends(get_admin)]


def check_llm_quota(db: Session, user: User) -> None:
    """Считает обращения к LLM за сутки: лимиты защищают бюджет API на публичном сайте."""
    settings = get_settings()
    since = utcnow() - timedelta(hours=24)

    recommendations = select(func.count(Recommendation.id)).where(Recommendation.created_at >= since)
    chats = select(func.count(ChatMessage.id)).where(
        ChatMessage.created_at >= since, ChatMessage.role == "user"
    )
    total = (db.scalar(recommendations) or 0) + (db.scalar(chats) or 0)
    if total >= settings.global_daily_llm_limit:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail="global_limit_reached")

    own_recommendations = recommendations.join(Assessment).where(Assessment.user_id == user.id)
    own_chats = chats.where(ChatMessage.user_id == user.id)
    own = (db.scalar(own_recommendations) or 0) + (db.scalar(own_chats) or 0)
    if own >= settings.user_daily_llm_limit:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail="daily_limit_reached")
