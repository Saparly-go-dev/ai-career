import os

os.environ["DATABASE_URL"] = "sqlite+pysqlite:///:memory:"
os.environ["JWT_SECRET"] = "test-secret-with-enough-length-for-hs256"
os.environ["ADMIN_EMAIL"] = "admin@example.com"
os.environ["ADMIN_PASSWORD"] = "admin-password"
# Переменные окружения важнее файла .env: тесты не должны брать из него настоящие ключи
# и отправлять платные запросы.
for name in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "LLM_MODEL"):
    os.environ[name] = ""
os.environ["LLM_PROVIDER"] = "anthropic"
os.environ["SMTP_HOST"] = ""

import pytest
from fastapi.testclient import TestClient

from app.db import Base, SessionLocal, engine
from app.llm import LLMError, RecommendationOutcome, Usage, get_llm
from app.main import app
from app.schemas import RecommendationItem, RecommendationResult
from app.seed import seed_database


class FakeLLM:
    """Подменяет Claude API: тесты проверяют приложение и не тратят токены."""

    def __init__(self):
        self.calls = 0
        self.error: LLMError | None = None
        self.last_history: list[dict] | None = None

    def recommend(self, careers, profile, free_text, language):
        self.calls += 1
        if self.error:
            raise self.error
        result = RecommendationResult(
            summary=f"summary in {language}",
            recommendations=[
                RecommendationItem(
                    career_slug=career["slug"],
                    match_percent=90 - index,
                    reasons=["reason"],
                    skill_gaps=[],
                    learning_path=["step"],
                )
                for index, career in enumerate(careers[:5])
            ],
        )
        usage = {"input_tokens": 1000, "output_tokens": 500}
        return RecommendationOutcome(
            model="claude-opus-5-5", usage=usage, latency_ms=1200, result=result
        )

    def stream_chat(self, careers, context, history, language):
        self.calls += 1
        self.last_history = history
        if self.error:
            raise self.error
        yield "Hel"
        yield "lo"
        yield Usage(
            model="claude-opus-5-5",
            usage={"input_tokens": 10, "output_tokens": 2},
            latency_ms=100,
        )


@pytest.fixture
def llm():
    return FakeLLM()


@pytest.fixture
def client(llm):
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as session:
        seed_database(session)
    app.dependency_overrides[get_llm] = lambda: llm
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def auth_headers(client, email="student@example.com") -> dict:
    response = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Student", "password": "password123", "consent": True},
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def admin_headers(client) -> dict:
    response = client.post(
        "/api/auth/login", json={"email": "admin@example.com", "password": "admin-password"}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def full_answers(client, value=4) -> dict:
    return {str(q["id"]): value for q in client.get("/api/questions").json()}
