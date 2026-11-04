from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import Base, SessionLocal, add_missing_columns, engine
from .routers import admin, assessments, auth, catalog, chat
from .seed import seed_database


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    Base.metadata.create_all(engine)
    add_missing_columns()
    with SessionLocal() as session:
        seed_database(session)
    yield


app = FastAPI(title="AI Career Guidance API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)

for router in (auth.router, catalog.router, assessments.router, chat.router, admin.router):
    app.include_router(router, prefix="/api")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/api/config")
def public_config() -> dict:
    """Страница конфиденциальности называет сервис ИИ, которому реально передаются данные."""
    return {"llm_provider": get_settings().llm_provider}
