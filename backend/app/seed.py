import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import get_settings
from .models import Career, Question, User, Vacancy
from .security import hash_password

SEED_DIR = Path(__file__).parent / "seed_data"

DEMO_COMPANIES = {
    "R": "Demo Gurluşyk",
    "I": "Demo Tehno",
    "A": "Demo Dizaýn",
    "S": "Demo Bilim",
    "E": "Demo Söwda",
    "C": "Demo Maliýe",
}
CITIES = ("ashgabat", "turkmenabat", "dashoguz", "mary", "balkanabat")
EMPLOYMENT = ("full_time", "part_time", "internship")
EXPERIENCE = ("none", "1_3", "3_plus")


def load_seed(name: str) -> list[dict]:
    return json.loads((SEED_DIR / name).read_text(encoding="utf-8"))


def demo_vacancies(careers: list[Career]) -> list[Vacancy]:
    """По одной вакансии на профессию. Приставка Demo не даёт спутать компанию с настоящей."""
    vacancies = []
    for index, career in enumerate(careers):
        employment = EMPLOYMENT[index % len(EMPLOYMENT)]
        vacancies.append(
            Vacancy(
                career_id=career.id,
                company=DEMO_COMPANIES[career.riasec[0]],
                city=CITIES[index % len(CITIES)],
                employment=employment,
                experience=(
                    "none" if employment == "internship" else EXPERIENCE[index % len(EXPERIENCE)]
                ),
            )
        )
    return vacancies


def seed_database(db: Session) -> None:
    """Заполняет только пустые таблицы, поэтому правки из админки не перезаписываются."""
    if not db.scalar(select(func.count(Career.id))):
        db.add_all(Career(**row) for row in load_seed("careers.json"))
    if not db.scalar(select(func.count(Question.id))):
        db.add_all(
            Question(position=position, **row)
            for position, row in enumerate(load_seed("questions.json"))
        )

    db.flush()
    if not db.scalar(select(func.count(Vacancy.id))):
        db.add_all(demo_vacancies(db.scalars(select(Career).order_by(Career.slug)).all()))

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
