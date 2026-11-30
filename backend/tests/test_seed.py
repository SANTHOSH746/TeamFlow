import pytest
from sqlalchemy import func, select


def test_demo_seed_is_development_only_and_repeatable(client, monkeypatch):
    from app.core import SessionLocal, settings
    from app.models import Activity, Comment, Member, Notification, Project, Task
    from app.seed import DEMO_DOMAIN, DEMO_PASSWORD, seed

    with monkeypatch.context() as config:
        config.setattr(settings, "app_env", "production")
        with pytest.raises(SystemExit, match="development"):
            seed()
        config.setattr(settings, "app_env", "development")
        assert seed()
        assert not seed()
        login = client.post(
            "/api/v1/auth/login", json={"email": f"admin@{DEMO_DOMAIN}", "password": DEMO_PASSWORD}
        )
        assert login.status_code == 200, login.text
        assert login.json()["user"]["name"] == "Alex Morgan"

    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Project)) == 3
        assert db.scalar(select(func.count()).select_from(Task)) >= 30
        assert db.scalar(select(func.count()).select_from(Task).where(Task.type == "Bug")) > 0
        assert dict(db.execute(select(Member.role, func.count()).group_by(Member.role)).all()) == {
            "admin": 1,
            "manager": 1,
            "developer": 5,
        }
        for table in (Comment, Activity, Notification):
            assert db.scalar(select(func.count()).select_from(table)) > 0
