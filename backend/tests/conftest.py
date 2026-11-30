import os
import secrets

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

APP_ORIGIN = "http://teamflow.test"


@pytest.fixture(scope="session")
def migrated_schema():
    """Isolate tests even when several jobs share a PostgreSQL instance."""
    database_url = os.environ.get("TEST_DATABASE_URL")
    if not database_url:
        pytest.exit("Set TEST_DATABASE_URL to a separate PostgreSQL database.")
    base_url = make_url(database_url)
    if base_url.get_backend_name() != "postgresql":
        pytest.exit("TEST_DATABASE_URL must be a PostgreSQL URL.")
    schema = f"teamflow_test_{secrets.token_hex(8)}"
    admin_engine = create_engine(base_url)
    with admin_engine.begin() as connection:
        connection.execute(CreateSchema(schema))
    env = pytest.MonkeyPatch()
    env.setenv(
        "DATABASE_URL",
        base_url.update_query_dict({"options": f"-csearch_path={schema}"}).render_as_string(
            hide_password=False
        ),
    )
    env.setenv("JWT_SECRET", secrets.token_hex(32))
    env.setenv("APP_ENV", "test")
    env.setenv("APP_ORIGIN", APP_ORIGIN)
    try:
        command.upgrade(Config("alembic.ini"), "head")
        yield
    finally:
        from app.core import engine

        engine.dispose()
        env.undo()
        with admin_engine.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        admin_engine.dispose()


@pytest.fixture
def client(migrated_schema):
    from app.auth import attempts
    from app.core import engine
    from app.main import app
    from app.models import Base

    tables = ", ".join(engine.dialect.identifier_preparer.quote(t.name) for t in Base.metadata.sorted_tables)
    with engine.begin() as connection:
        connection.execute(text(f"TRUNCATE TABLE {tables} RESTART IDENTITY CASCADE"))
    attempts.clear()
    with TestClient(app, base_url=APP_ORIGIN) as http:
        yield http
