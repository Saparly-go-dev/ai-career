import json
from collections import Counter
from statistics import median

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from ..config import BACKEND_DIR
from ..deps import DB, AdminUser
from ..llm import usage_cost
from ..models import Assessment, Career, ChatMessage, Question, Recommendation, User
from ..schemas import CareerIn, CareerOut, QuestionIn, QuestionOut, RoleIn, UserOut

router = APIRouter(prefix="/admin", tags=["admin"])

EVAL_SUMMARY = BACKEND_DIR / "eval" / "results" / "summary.json"


def _percentile_95(values: list[int]) -> int | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(len(ordered) * 0.95))]


@router.get("/metrics")
def metrics(_: AdminUser, db: DB):
    recommendations = db.scalars(select(Recommendation)).all()
    replies = db.scalars(select(ChatMessage).where(ChatMessage.role == "assistant")).all()
    ratings = [r.rating for r in recommendations if r.rating is not None]
    rec_latency = [r.latency_ms for r in recommendations]
    chat_latency = [r.latency_ms for r in replies if r.latency_ms is not None]
    top_careers = Counter(
        item["career_slug"] for r in recommendations for item in r.result["recommendations"][:1]
    )
    codes = Counter(profile["code"] for profile in db.scalars(select(Assessment.profile)).all())
    usages = [(r.model, r.usage) for r in recommendations] + [
        (r.model, r.usage) for r in replies if r.model
    ]

    eval_summary = None
    if EVAL_SUMMARY.exists():
        eval_summary = json.loads(EVAL_SUMMARY.read_text(encoding="utf-8"))

    return {
        "totals": {
            "users": db.scalar(select(func.count(User.id))),
            "assessments": db.scalar(select(func.count(Assessment.id))),
            "recommendations": len(recommendations),
            "chat_replies": len(replies),
        },
        "rating": {
            "count": len(ratings),
            "average": round(sum(ratings) / len(ratings), 2) if ratings else None,
            "distribution": {str(n): ratings.count(n) for n in range(1, 6)},
        },
        "latency_ms": {
            "recommendation_median": round(median(rec_latency)) if rec_latency else None,
            "recommendation_p95": _percentile_95(rec_latency),
            "chat_median": round(median(chat_latency)) if chat_latency else None,
            "chat_p95": _percentile_95(chat_latency),
        },
        "usage": {
            "input_tokens": sum(u.get("input_tokens", 0) for _, u in usages),
            "output_tokens": sum(u.get("output_tokens", 0) for _, u in usages),
            "cache_read_input_tokens": sum(u.get("cache_read_input_tokens", 0) for _, u in usages),
            "estimated_cost_usd": round(sum(usage_cost(m, u) for m, u in usages), 4),
        },
        "languages": dict(Counter(r.language for r in recommendations)),
        "top_careers": top_careers.most_common(10),
        "top_codes": codes.most_common(10),
        "evaluation": eval_summary,
    }


# --- Профессии ---


@router.get("/careers", response_model=list[CareerOut])
def list_careers(_: AdminUser, db: DB):
    return db.scalars(select(Career).order_by(Career.slug)).all()


@router.post("/careers", response_model=CareerOut, status_code=status.HTTP_201_CREATED)
def create_career(payload: CareerIn, _: AdminUser, db: DB):
    career = Career(**payload.model_dump())
    db.add(career)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="slug_taken") from error
    return career


@router.put("/careers/{career_id}", response_model=CareerOut)
def update_career(career_id: int, payload: CareerIn, _: AdminUser, db: DB):
    career = db.get(Career, career_id)
    if career is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="not_found")
    for field, value in payload.model_dump().items():
        setattr(career, field, value)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="slug_taken") from error
    return career


# --- Вопросы. Удаления нет: старые результаты ссылаются на вопросы, поэтому их только отключают. ---


@router.get("/questions", response_model=list[QuestionOut])
def list_questions(_: AdminUser, db: DB):
    return db.scalars(select(Question).order_by(Question.position, Question.id)).all()


@router.post("/questions", response_model=QuestionOut, status_code=status.HTTP_201_CREATED)
def create_question(payload: QuestionIn, _: AdminUser, db: DB):
    question = Question(**payload.model_dump())
    db.add(question)
    db.commit()
    return question


@router.put("/questions/{question_id}", response_model=QuestionOut)
def update_question(question_id: int, payload: QuestionIn, _: AdminUser, db: DB):
    question = db.get(Question, question_id)
    if question is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="not_found")
    for field, value in payload.model_dump().items():
        setattr(question, field, value)
    db.commit()
    return question


# --- Пользователи ---


@router.get("/users", response_model=list[UserOut])
def list_users(_: AdminUser, db: DB):
    return db.scalars(select(User).order_by(User.created_at.desc())).all()


@router.put("/users/{user_id}/role", response_model=UserOut)
def set_role(user_id: int, payload: RoleIn, admin: AdminUser, db: DB):
    if user_id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="cannot_change_own_role")
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="not_found")
    user.role = payload.role
    db.commit()
    return user


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, admin: AdminUser, db: DB):
    if user_id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="cannot_delete_self")
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="not_found")
    db.delete(user)
    db.commit()
