import re
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import delete, or_, select
from sqlalchemy.dialects.postgresql import insert

from .core import SessionLocal, now
from .models import Activity, Label, Notification, Project, ProjectMember, Task, TaskLabel, User, Workspace
from .repositories import member, record


def require_membership(db, workspace_id, user_id, *roles):
    membership = member(db, workspace_id, user_id)
    if not membership:
        raise HTTPException(404, "Workspace resource not found.")
    if roles and membership.role not in roles:
        raise HTTPException(403, "You do not have permission for this action.")
    return membership


def lock_workspace(db, workspace_id):
    db.scalar(select(Workspace).filter_by(id=workspace_id).with_for_update())


def project_access(db, project_id, user_id, *roles):
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found.")
    membership = require_membership(db, project.workspace_id, user_id, *roles)
    if membership.role == "developer" and not is_project_member(db, project.id, user_id):
        raise HTTPException(404, "Project not found.")
    return project, membership


def is_project_member(db, project_id, user_id):
    return db.scalar(select(ProjectMember.id).filter_by(project_id=project_id, user_id=user_id)) is not None


def task_access(db, task_id, user_id):
    task = db.get(Task, task_id, populate_existing=True)
    if not task:
        raise HTTPException(404, "Issue not found.")
    project, membership = project_access(db, task.project_id, user_id)
    if membership.role == "developer" and user_id not in (task.reporter_id, task.assignee_id):
        raise HTTPException(404, "Issue not found.")
    return task, project, membership


def lock_task(db, task_id, user_id):
    _, project, _ = task_access(db, task_id, user_id)
    lock_workspace(db, project.workspace_id)
    db.refresh(project)
    task, project, membership = task_access(db, task_id, user_id)
    ensure_active(project)
    return task, project, membership


def ensure_active(project):
    if project.status == "Archived":
        raise HTTPException(409, "This project is archived.")


def validate_dates(start, end):
    if start and end and end < start:
        raise HTTPException(400, "The deadline cannot precede the project start date.")


def validate_manager(db, project):
    membership = member(db, project.workspace_id, project.manager_id)
    if not membership or membership.role == "developer":
        raise HTTPException(400, "Select a workspace manager or admin.")


def validate_assignee(db, project, user_id):
    if user_id is None:
        return
    if not member(db, project.workspace_id, user_id) or not is_project_member(db, project.id, user_id):
        raise HTTPException(400, "Select an assignee from the project members.")


def task_record(db, task):
    labels = db.scalars(
        select(Label.name)
        .join(TaskLabel, TaskLabel.label_id == Label.id)
        .where(TaskLabel.task_id == task.id)
        .order_by(Label.name)
    ).all()
    return {
        **record(task),
        "issue_id": f"TF-{task.id + 100}",
        "label_ids": list(db.scalars(select(TaskLabel.label_id).filter_by(task_id=task.id))),
        "labels": labels,
        "assignee": db.get(User, task.assignee_id).name if task.assignee_id else None,
    }


def set_labels(db, task, workspace_id, label_ids):
    distinct = set(label_ids)
    matching = set(
        db.scalars(select(Label.id).where(Label.workspace_id == workspace_id, Label.id.in_(distinct)))
    )
    if matching != distinct:
        raise HTTPException(400, "Select labels from this workspace.")
    db.execute(delete(TaskLabel).where(TaskLabel.task_id == task.id))
    db.add_all(TaskLabel(task_id=task.id, label_id=label_id) for label_id in distinct)


def append_activity(db, task, user_id, event, previous=None, current=None):
    db.add(
        Activity(
            task_id=task.id,
            actor_id=user_id,
            event=event,
            previous=None if previous is None else str(previous),
            current=None if current is None else str(current),
        )
    )


def notify(db, task, user_id, message):
    if user_id:
        db.add(Notification(task_id=task.id, user_id=user_id, message=message))


def mention_emails(body: str) -> set[str]:
    return {email.lower().rstrip(".") for email in re.findall(r"@([\w.+-]+@[\w.-]+\.[a-zA-Z]{2,})", body)}


def mention_people(db, task, author, body: str, previous_body: str = ""):
    emails = mention_emails(body) - mention_emails(previous_body)
    if not emails:
        return
    for user in db.scalars(select(User).where(User.email.in_(emails), User.id != author.id)):
        try:
            task_access(db, task.id, user.id)
        except HTTPException:
            continue
        notify(db, task, user.id, f"{author.name} mentioned you on TF-{task.id + 100}")


def reorder(db, task, before_id):
    neighbors = list(
        db.scalars(
            select(Task)
            .where(Task.project_id == task.project_id, Task.status == task.status, Task.id != task.id)
            .order_by(Task.position, Task.id)
        )
    )
    index = next((i for i, row in enumerate(neighbors) if row.id == before_id), len(neighbors))
    if before_id is not None and index == len(neighbors):
        raise HTTPException(400, "The target issue is outside the destination column.")
    neighbors.insert(index, task)
    for position, row in enumerate(neighbors):
        row.position = position


def assign_status(task, status):
    if task.status != status:
        task.status = status
        task.completed_at = now() if status == "Completed" else None


def issue_query_for_user(query, role, user_id):
    return (
        query.where(or_(Task.assignee_id == user_id, Task.reporter_id == user_id))
        if role == "developer"
        else query
    )


def deadline_reminders():
    today = now().date()
    with SessionLocal.begin() as db:
        query = (
            select(Task)
            .join(Project)
            .where(
                Project.status != "Archived",
                Task.status != "Completed",
                Task.assignee_id.is_not(None),
                Task.due_date.between(today, today + timedelta(days=2)),
            )
        )
        for task in db.scalars(query):
            stmt = insert(Notification).values(
                task_id=task.id,
                user_id=task.assignee_id,
                message=f"TF-{task.id + 100} is due {task.due_date}",
                dedupe=f"due:{task.id}:{task.assignee_id}:{task.due_date}",
            )
            db.execute(stmt.on_conflict_do_nothing(index_elements=["dedupe"]))
