from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..deps import DB, ConsentedUser, CurrentUser, LLMDep, check_llm_quota, llm_http_error
from ..llm import LLMError
from ..models import Assessment, Career, Question, Recommendation, User
from ..schemas import (
    AssessmentIn,
    AssessmentOut,
    CareerOut,
    RatingIn,
    RecommendationOut,
    RecommendationRequest,
)
from ..scoring import IncompleteAnswers, build_profile

router = APIRouter(tags=["assessments"])


def active_careers(db: Session) -> list[dict]:
    careers = db.scalars(select(Career).where(Career.active)).all()
    return [CareerOut.model_validate(career).model_dump() for career in careers]


def own_assessment(db: Session, user: User, assessment_id: int) -> Assessment:
    assessment = db.scalar(
        select(Assessment)
        .where(Assessment.id == assessment_id, Assessment.user_id == user.id)
        .options(selectinload(Assessment.recommendations))
    )
    if assessment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="not_found")
    return assessment


@router.post("/assessments", response_model=AssessmentOut, status_code=status.HTTP_201_CREATED)
def create_assessment(payload: AssessmentIn, user: CurrentUser, db: DB):
    questions = db.scalars(select(Question).where(Question.active)).all()
    try:
        profile = build_profile(list(questions), payload.answers)
    except IncompleteAnswers as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="incomplete_answers"
        ) from error
    assessment = Assessment(
        user_id=user.id,
        answers={str(key): value for key, value in payload.answers.items()},
        profile=profile,
        free_text=payload.free_text.strip(),
        recommendations=[],
    )
    db.add(assessment)
    db.commit()
    return assessment


@router.get("/assessments", response_model=list[AssessmentOut])
def list_assessments(user: CurrentUser, db: DB):
    return db.scalars(
        select(Assessment)
        .where(Assessment.user_id == user.id)
        .options(selectinload(Assessment.recommendations))
        .order_by(Assessment.created_at.desc())
    ).all()


@router.get("/assessments/{assessment_id}", response_model=AssessmentOut)
def get_assessment(assessment_id: int, user: CurrentUser, db: DB):
    return own_assessment(db, user, assessment_id)


@router.post("/assessments/{assessment_id}/recommendations", response_model=RecommendationOut)
def create_recommendation(
    assessment_id: int, payload: RecommendationRequest, user: ConsentedUser, db: DB, llm: LLMDep
):
    assessment = own_assessment(db, user, assessment_id)
    for existing in assessment.recommendations:
        if existing.language == payload.language:
            return existing

    check_llm_quota(db, user)
    try:
        outcome = llm.recommend(
            active_careers(db), assessment.profile, assessment.free_text, payload.language
        )
    except LLMError as error:
        raise llm_http_error(error) from error

    recommendation = Recommendation(
        assessment_id=assessment.id,
        language=payload.language,
        result=outcome.result.model_dump(),
        model=outcome.model,
        usage=outcome.usage,
        latency_ms=outcome.latency_ms,
    )
    db.add(recommendation)
    try:
        db.commit()
    except IntegrityError:
        # Параллельный запрос уже сохранил результат на этом языке, отдаём его.
        db.rollback()
        return db.scalar(
            select(Recommendation).where(
                Recommendation.assessment_id == assessment_id,
                Recommendation.language == payload.language,
            )
        )
    return recommendation


@router.put("/recommendations/{recommendation_id}/rating", response_model=RecommendationOut)
def rate_recommendation(recommendation_id: int, payload: RatingIn, user: CurrentUser, db: DB):
    recommendation = db.scalar(
        select(Recommendation)
        .join(Assessment)
        .where(Recommendation.id == recommendation_id, Assessment.user_id == user.id)
    )
    if recommendation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="not_found")
    recommendation.rating = payload.rating
    db.commit()
    return recommendation
