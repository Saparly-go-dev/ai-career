from collections.abc import Iterator

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool

from .config import get_settings

_url = get_settings().sqlalchemy_url
_engine_options = (
    {"connect_args": {"check_same_thread": False}, "poolclass": StaticPool}
    if _url.startswith("sqlite")
    else {"pool_pre_ping": True}
)

engine = create_engine(_url, **_engine_options)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def add_missing_columns() -> None:
    """create_all не меняет существующие таблицы, поэтому новые необязательные поля добавляем сами."""
    inspector = inspect(engine)
    preparer = engine.dialect.identifier_preparer
    with engine.begin() as connection:
        for table in Base.metadata.sorted_tables:
            existing = {column["name"] for column in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name not in existing and column.nullable:
                    column_type = column.type.compile(engine.dialect)
                    connection.execute(
                        text(
                            f"ALTER TABLE {preparer.quote(table.name)} "
                            f"ADD COLUMN {preparer.quote(column.name)} {column_type}"
                        )
                    )


def get_db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session
