from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")
    database_url: str
    jwt_secret: str
    app_env: str = "development"
    app_origin: str = "http://localhost:5173"

    @property
    def secure(self):
        return self.app_env != "development" and self.app_env != "test"


settings = Settings()
if len(settings.jwt_secret) < 32:
    raise RuntimeError("Set JWT_SECRET to at least 32 characters.")
engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def session():
    with SessionLocal() as db, db.begin():
        yield db


def now():
    return datetime.now(UTC).replace(tzinfo=None)


DB = Annotated[Session, Depends(session)]
