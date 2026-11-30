from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from .models import Base, Member, Project, ProjectMember, Task


def member(db: Session, workspace_id: int, user_id: int) -> Member | None:
    return db.scalar(select(Member).filter_by(workspace_id=workspace_id, user_id=user_id))


def projects_for(workspace_id: int, user_id: int, role: str) -> Select[tuple[Project]]:
    query = select(Project).where(Project.workspace_id == workspace_id)
    if role == "developer":
        query = query.where(Project.id.in_(select(ProjectMember.project_id).filter_by(user_id=user_id)))
    return query


def tasks_for(workspace_id: int, user_id: int, role: str) -> Select[tuple[Task]]:
    projects = projects_for(workspace_id, user_id, role).with_only_columns(Project.id)
    return select(Task).where(Task.project_id.in_(projects))


def record(row: Base, *omit: str) -> dict[str, Any]:
    values = {}
    for column in row.__table__.columns:
        if column.key in omit:
            continue
        value = getattr(row, column.key)
        values[column.key] = (
            value.replace(tzinfo=UTC) if isinstance(value, datetime) and not value.tzinfo else value
        )
    return values
