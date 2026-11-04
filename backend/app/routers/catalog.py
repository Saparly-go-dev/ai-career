from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from ..deps import DB
from ..models import Career, Question
from ..schemas import CareerOut, QuestionOut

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


@router.get("/questions", response_model=list[QuestionOut])
def list_questions(db: DB):
    return db.scalars(
        select(Question).where(Question.active).order_by(Question.position, Question.id)
    ).all()
