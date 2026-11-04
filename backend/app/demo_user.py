"""Создаёт тестового пользователя для локальной разработки: python -m app.demo_user

Пароль известен всем, кто видит README, поэтому на публичном сайте этот скрипт запускать нельзя.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import SessionLocal
from .models import User, utcnow
from .security import hash_password, verify_password

DEMO_EMAIL = "demo@example.com"
DEMO_PASSWORD = "Demo-Student-2026"
DEMO_NAME = "Demo Student"


def ensure_demo_user(db: Session) -> User:
    """Повторный запуск возвращает пользователю пароль из README."""
    user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    if user is None:
        user = User(
            email=DEMO_EMAIL,
            full_name=DEMO_NAME,
            password_hash=hash_password(DEMO_PASSWORD),
            consent_at=utcnow(),
        )
        db.add(user)
    elif not verify_password(DEMO_PASSWORD, user.password_hash):
        user.password_hash = hash_password(DEMO_PASSWORD)
        user.password_changed_at = utcnow()
    db.commit()
    return user


if __name__ == "__main__":
    with SessionLocal() as session:
        created = ensure_demo_user(session)
    print(f"{created.email} (role: {created.role})")
