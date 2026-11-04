import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import get_settings
from .models import Career, Question, User
from .security import hash_password

SEED_DIR = Path(__file__).parent / "seed_data"


def load_seed(name: str) -> list[dict]:
    return json.loads((SEED_DIR / name).read_text(encoding="utf-8"))


def seed_database(db: Session) -> None:
    """Заполняет только пустые таблицы, поэтому правки из админки не перезаписываются."""
    if not db.scalar(select(func.count(Career.id))):
        db.add_all(Career(**row) for row in load_seed("careers.json"))
    if not db.scalar(select(func.count(Question.id))):
        db.add_all(
            Question(position=position, **row)
            for position, row in enumerate(load_seed("questions.json"))
        )

    settings = get_settings()
    if settings.admin_email and settings.admin_password:
        email = settings.admin_email.lower()
        if not db.scalar(select(User).where(User.email == email)):
            db.add(
                User(
                    email=email,
                    full_name="Administrator",
                    password_hash=hash_password(settings.admin_password),
                    role="admin",
                )
            )
    db.commit()
