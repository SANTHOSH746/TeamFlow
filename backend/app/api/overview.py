from collections import Counter
from datetime import timedelta

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from ..auth import CurrentUser
from ..core import DB, now
from ..models import Activity, Notification, Project, Task, User
from ..repositories import projects_for, record, tasks_for
from ..services import issue_query_for_user, project_access, require_membership, task_access

router = APIRouter()


@router.get("/analytics")
def analytics(
    workspace_id: int, db: DB, user: CurrentUser, project_id: int | None = None, mine: bool = False
):
    membership = require_membership(db, workspace_id, user.id)
    projects = projects_for(workspace_id, user.id, membership.role)
    tasks = issue_query_for_user(tasks_for(workspace_id, user.id, membership.role), membership.role, user.id)
    if project_id is not None:
        project, _ = project_access(db, project_id, user.id)
        if project.workspace_id != workspace_id:
            raise HTTPException(404, "Project not found.")
        projects = projects.where(Project.id == project_id)
        tasks = tasks.where(Task.project_id == project_id)
    else:
        projects = projects.where(Project.status != "Archived")
        tasks = tasks.where(Task.project_id.in_(projects.with_only_columns(Project.id)))
    if mine:
        tasks = tasks.where(Task.assignee_id == user.id)
    project_rows = list(db.scalars(projects))
    rows = list(db.scalars(tasks))
    today = now().date()
    done = [row for row in rows if row.completed_at]
    pending = [row for row in rows if not row.completed_at]
    dated = sorted((row for row in pending if row.due_date), key=lambda row: row.due_date)
    overdue = [row for row in dated if row.due_date < today]
    people = dict(
        db.execute(
            select(User.id, User.name).where(
                User.id.in_({row.assignee_id for row in pending if row.assignee_id})
            )
        ).all()
    )
    names = Counter(people.values())
    workload = Counter()
    for row in pending:
        name = people.get(row.assignee_id, "Unassigned")
        label = (
            f"{name} (#{row.assignee_id})"
            if row.assignee_id and (names[name] > 1 or name == "Unassigned")
            else name
        )
        workload[label] += 1
    completed_dates = Counter(row.completed_at.date() for row in done)
    activity_rows = db.execute(
        select(Activity, User.name)
        .join(User, Activity.actor_id == User.id)
        .where(Activity.task_id.in_(tasks.with_only_columns(Task.id)))
        .order_by(Activity.id.desc())
        .limit(8)
    )
    return {
        "projects": len(project_rows),
        "active_projects": sum(p.status == "Active" for p in project_rows),
        "total": len(rows),
        "completed": len(done),
        "pending": len(pending),
        "overdue": len(overdue),
        "critical": sum(row.priority == "Critical" for row in rows),
        "completion": round(100 * len(done) / len(rows)) if rows else 0,
        "status": dict(Counter(row.status for row in rows)),
        "priority": dict(Counter(row.priority for row in rows)),
        "workload": dict(workload),
        "trend": [
            {"name": day.isoformat(), "value": completed_dates[day]}
            for day in (today - timedelta(days=offset) for offset in range(6, -1, -1))
        ],
        "upcoming_tasks": [record(row) for row in dated if row.due_date >= today][:8],
        "overdue_tasks": [record(row) for row in overdue[:8]],
        "recently_completed": [
            record(row) for row in sorted(done, key=lambda t: t.completed_at, reverse=True)[:8]
        ],
        "recent_activity": [{**record(row), "actor": name} for row, name in activity_rows],
    }


@router.get("/notifications")
def notifications(db: DB, user: CurrentUser, workspace_id: int | None = None):
    filters = [Notification.user_id == user.id]
    if workspace_id is not None:
        require_membership(db, workspace_id, user.id)
        filters.append(Project.workspace_id == workspace_id)
    query = select(Notification).join(Task).join(Project).where(*filters).order_by(Notification.id.desc())
    visible = []
    for row in db.scalars(query):
        try:
            task_access(db, row.task_id, user.id)
        except HTTPException:
            continue
        visible.append(record(row))
        if len(visible) == 100:
            break
    return visible


@router.patch("/notifications/{nid}")
def read_notification(nid: int, db: DB, user: CurrentUser, read: bool = True):
    row = db.scalar(select(Notification).filter_by(id=nid, user_id=user.id))
    if not row:
        raise HTTPException(404, "Notification not found.")
    task_access(db, row.task_id, user.id)
    row.read = read
    return {"id": row.id, "read": row.read}
