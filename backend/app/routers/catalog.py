from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from ..deps import DB
from ..models import Career, Question, Vacancy
from ..schemas import CareerOut, QuestionOut, VacancyOut

router = APIRouter(tags=["catalog"])


@router.get("/careers", response_model=list[CareerOut])
def list_careers(db: DB):
    return db.scalars(select(Career).where(Career.active).order_by(Career.slug)).all()


@router.get("/careers/{slug}", response_model=CareerOut)
def get_career(slug: str, db: DB):
    career = db.scalar(select(Career).where(Career.slug == slug, Career.active))
    if career is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="not_found")
    return career


@router.get("/vacancies", response_model=list[VacancyOut])
def list_vacancies(db: DB):
    return db.scalars(
        select(Vacancy)
        .join(Career)
        .where(Career.active)
        .options(joinedload(Vacancy.career))
        .order_by(Vacancy.id)
    ).all()


@router.get("/questions", response_model=list[QuestionOut])
def list_questions(db: DB):
    return db.scalars(
        select(Question).where(Question.active).order_by(Question.position, Question.id)
    ).all()
