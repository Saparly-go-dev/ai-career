from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str = "postgresql+psycopg:///ai_career"
    jwt_secret: str
    jwt_ttl_hours: int = 24 * 7
    cors_origins: str = "http://localhost:5180"

    frontend_url: str = "http://localhost:5180"

    llm_provider: Literal["anthropic", "openai", "gemini"] = "anthropic"
    anthropic_api_key: str | None = None
    openai_api_key: str | None = None
    gemini_api_key: str | None = None
    llm_model: str | None = None
    # Только для Gemini: запасная модель, если основная перегружена или соединение оборвалось.
    llm_fallback_model: str | None = None
    # Защита бюджета API: запросы к LLM за последние 24 часа.
    user_daily_llm_limit: int = 30
    global_daily_llm_limit: int = 500

    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None

    admin_email: str | None = None
    admin_password: str | None = None

    @property
    def sqlalchemy_url(self) -> str:
        # Хостинги выдают адрес вида postgres://, а SQLAlchemy нужен явный драйвер.
        for prefix in ("postgres://", "postgresql://"):
            if self.database_url.startswith(prefix):
                return "postgresql+psycopg://" + self.database_url.removeprefix(prefix)
        return self.database_url

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
