from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..deps import DB, CurrentUser
from ..mailer import send_reset_email
from ..models import LoginAttempt, PasswordResetToken, User, as_utc, utcnow
from ..schemas import (
    ConsentIn,
    DeleteAccountIn,
    ForgotPasswordIn,
    LoginIn,
    RegisterIn,
    ResetPasswordIn,
    TokenOut,
    UserOut,
)
from ..security import (
    burn_password_check,
    create_token,
    hash_password,
    hash_reset_token,
    new_reset_token,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])

LOGIN_WINDOW = timedelta(minutes=15)
# Пара почта+IP блокируется быстро. Отдельные пороги ловят перебор многих паролей с разных адресов
# и многих почт с одного адреса, но не дают чужому человеку легко заблокировать чужой аккаунт.
MAX_FAILURES_EMAIL_IP = 5
MAX_FAILURES_EMAIL = 20
MAX_FAILURES_IP = 30

RESET_WINDOW = timedelta(hours=1)
RESET_TOKEN_TTL = timedelta(hours=1)
MAX_RESETS_PER_EMAIL = 3
MAX_RESETS_PER_IP = 10

ATTEMPT_RETENTION = timedelta(days=1)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _record_attempt(db: Session, kind: str, email: str, ip: str) -> None:
    db.execute(delete(LoginAttempt).where(LoginAttempt.created_at < utcnow() - ATTEMPT_RETENTION))
    db.add(LoginAttempt(kind=kind, email=email, ip=ip))
    db.commit()


def _count_attempts(db: Session, kind: str, window: timedelta, *conditions) -> int:
    query = select(func.count(LoginAttempt.id)).where(
        LoginAttempt.kind == kind, LoginAttempt.created_at >= utcnow() - window, *conditions
    )
    return db.scalar(query) or 0


def _check_login_allowed(db: Session, email: str, ip: str) -> None:
    by_email = LoginAttempt.email == email
    by_ip = LoginAttempt.ip == ip
    if (
        _count_attempts(db, "login", LOGIN_WINDOW, by_email, by_ip) >= MAX_FAILURES_EMAIL_IP
        or _count_attempts(db, "login", LOGIN_WINDOW, by_email) >= MAX_FAILURES_EMAIL
        or _count_attempts(db, "login", LOGIN_WINDOW, by_ip) >= MAX_FAILURES_IP
    ):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail="too_many_attempts")


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterIn, db: DB):
    email = payload.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, detail="email_taken")
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        consent_at=utcnow(),
    )
    db.add(user)
    db.commit()
    return TokenOut(access_token=create_token(user.id), user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenOut)
def login(payload: LoginIn, request: Request, db: DB):
    email = payload.email.lower()
    ip = _client_ip(request)
    _check_login_allowed(db, email, ip)

    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        burn_password_check(payload.password)
    if user is None or not verify_password(payload.password, user.password_hash):
        _record_attempt(db, "login", email, ip)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="bad_credentials")

    db.execute(
        delete(LoginAttempt).where(
            LoginAttempt.kind == "login", LoginAttempt.email == email, LoginAttempt.ip == ip
        )
    )
    db.commit()
    return TokenOut(access_token=create_token(user.id), user=UserOut.model_validate(user))


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(
    payload: ForgotPasswordIn, request: Request, background: BackgroundTasks, db: DB
):
    """Ответ всегда одинаков, чтобы нельзя было проверить, зарегистрирована ли почта."""
    email = payload.email.lower()
    ip = _client_ip(request)
    if _count_attempts(db, "reset", RESET_WINDOW, LoginAttempt.ip == ip) >= MAX_RESETS_PER_IP:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail="too_many_attempts")

    allowed = (
        _count_attempts(db, "reset", RESET_WINDOW, LoginAttempt.email == email)
        < MAX_RESETS_PER_EMAIL
    )
    _record_attempt(db, "reset", email, ip)

    user = db.scalar(select(User).where(User.email == email)) if allowed else None
    if user is not None:
        token = new_reset_token()
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_reset_token(token),
                expires_at=utcnow() + RESET_TOKEN_TTL,
            )
        )
        db.commit()
        # Письмо уходит в фоне: иначе почту можно было бы угадать по времени ответа.
        background.add_task(send_reset_email, user.email, token, payload.language)
    return {"status": "accepted"}


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(payload: ResetPasswordIn, db: DB):
    stored = db.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == hash_reset_token(payload.token)
        )
    )
    if stored is None or as_utc(stored.expires_at) < utcnow():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="invalid_reset_token")

    user = db.get(User, stored.user_id)
    user.password_hash = hash_password(payload.password)
    # Все выданные ранее сессии перестают действовать.
    user.password_changed_at = utcnow()
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    db.execute(
        delete(LoginAttempt).where(LoginAttempt.kind == "login", LoginAttempt.email == user.email)
    )
    db.commit()


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@router.put("/consent", response_model=UserOut)
def set_consent(payload: ConsentIn, user: CurrentUser, db: DB):
    user.consent_at = utcnow() if payload.accepted else None
    db.commit()
    return user


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(payload: DeleteAccountIn, user: CurrentUser, db: DB):
    """Удаляет аккаунт и все его данные. Пароль защищает от удаления с чужого открытого сайта."""
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="wrong_password")
    if user.role == "admin":
        admins = db.scalar(select(func.count(User.id)).where(User.role == "admin"))
        if admins == 1:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="last_admin")
    db.delete(user)
    db.commit()
