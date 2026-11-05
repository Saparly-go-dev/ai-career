from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Language = Literal["ru", "en", "tk"]
LANGUAGES: tuple[str, ...] = ("ru", "en", "tk")
RIASEC = "RIASEC"
SKILL_KEYS = (
    "analytical",
    "programming",
    "math",
    "communication",
    "leadership",
    "creativity",
    "technical",
    "languages",
    "organization",
    "empathy",
)


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Авторизация ---


class NewPassword(BaseModel):
    password: str = Field(min_length=8)

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, value: str) -> str:
        if len(value.encode()) > 72:
            raise ValueError("password is too long")
        return value


class RegisterIn(NewPassword):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=120)
    consent: Literal[True]


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ForgotPasswordIn(BaseModel):
    email: EmailStr
    language: Language


class ResetPasswordIn(NewPassword):
    token: str = Field(min_length=1, max_length=200)


class ConsentIn(BaseModel):
    accepted: bool


class DeleteAccountIn(BaseModel):
    password: str


class UserOut(ORMModel):
    id: int
    email: str
    full_name: str
    role: str
    created_at: datetime
    consent_at: datetime | None


class TokenOut(BaseModel):
    access_token: str
    user: UserOut


# --- Каталог и вопросы ---


class CareerText(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(min_length=1, max_length=1000)


class CareerI18n(BaseModel):
    ru: CareerText
    en: CareerText
    tk: CareerText


class CareerIn(BaseModel):
    slug: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)
    riasec: str = Field(min_length=1, max_length=3)
    skills: list[str] = []
    i18n: CareerI18n
    active: bool = True

    @field_validator("riasec")
    @classmethod
    def valid_code(cls, value: str) -> str:
        value = value.upper()
        if any(letter not in RIASEC for letter in value) or len(set(value)) != len(value):
            raise ValueError("riasec must use distinct letters from RIASEC")
        return value

    @field_validator("skills")
    @classmethod
    def known_skills(cls, value: list[str]) -> list[str]:
        unknown = set(value) - set(SKILL_KEYS)
        if unknown:
            raise ValueError(f"unknown skills: {sorted(unknown)}")
        return value


class CareerOut(ORMModel):
    id: int
    slug: str
    riasec: str
    skills: list[str]
    i18n: dict
    active: bool


class VacancyOut(ORMModel):
    id: int
    company: str
    city: str
    employment: str
    experience: str
    career: CareerOut


class QuestionI18n(BaseModel):
    ru: str = Field(min_length=1, max_length=300)
    en: str = Field(min_length=1, max_length=300)
    tk: str = Field(min_length=1, max_length=300)


class QuestionIn(BaseModel):
    kind: Literal["riasec", "skill"]
    dimension: str
    position: int = 0
    i18n: QuestionI18n
    active: bool = True

    @field_validator("dimension")
    @classmethod
    def valid_dimension(cls, value: str, info) -> str:
        allowed = list(RIASEC) if info.data.get("kind") == "riasec" else SKILL_KEYS
        if value not in allowed:
            raise ValueError(f"dimension must be one of {list(allowed)}")
        return value


class QuestionOut(ORMModel):
    id: int
    kind: str
    dimension: str
    position: int
    i18n: dict
    active: bool


# --- Тест и рекомендации ---


class AssessmentIn(BaseModel):
    answers: dict[int, int]
    free_text: str = Field(default="", max_length=2000)


class RecommendationItem(BaseModel):
    career_slug: str
    match_percent: int = Field(ge=0, le=100)
    reasons: list[str]
    skill_gaps: list[str]
    learning_path: list[str]


class RecommendationResult(BaseModel):
    summary: str
    recommendations: list[RecommendationItem]


class RecommendationOut(ORMModel):
    id: int
    assessment_id: int
    language: str
    result: RecommendationResult
    model: str
    rating: int | None
    created_at: datetime


class AssessmentOut(ORMModel):
    id: int
    profile: dict
    free_text: str
    created_at: datetime
    recommendations: list[RecommendationOut]


class RecommendationRequest(BaseModel):
    language: Language


class RatingIn(BaseModel):
    rating: int = Field(ge=1, le=5)


# --- Чат ---


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: Language


class ChatMessageOut(ORMModel):
    id: int
    role: str
    content: str
    created_at: datetime


# --- Админка ---


class RoleIn(BaseModel):
    role: Literal["user", "admin"]
