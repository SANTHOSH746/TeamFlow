from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, or_, select

from ..auth import CurrentUser
from ..core import DB, now
from ..models import Activity, Comment, Task, TaskLabel, User
from ..repositories import record, tasks_for
from ..schemas import CommentInput, IssueType, Priority, Stage, TaskCreate, TaskEdit
from ..services import (
    append_activity,
    assign_status,
    ensure_active,
    issue_query_for_user,
    lock_task,
    lock_workspace,
    mention_people,
    notify,
    project_access,
    reorder,
    require_membership,
    set_labels,
    task_access,
    task_record,
    validate_assignee,
    validate_dates,
)

router = APIRouter()


@router.get("/tasks")
def list_tasks(
    workspace_id: int,
    db: DB,
    user: CurrentUser,
    project_id: int | None = None,
    status: Stage | None = None,
    priority: Priority | None = None,
    type: IssueType | None = None,
    label_id: int | None = None,
    assignee_id: int | None = None,
    mine: bool = False,
    search: str = Query("", max_length=180),
    page: int = Query(1, ge=1),
    limit: int = Query(25, ge=1, le=200),
    sort: Literal["board", "newest", "deadline"] = "board",
):
    membership = require_membership(db, workspace_id, user.id)
    query = issue_query_for_user(tasks_for(workspace_id, user.id, membership.role), membership.role, user.id)
    for column, value in (
        (Task.project_id, project_id),
        (Task.status, status),
        (Task.priority, priority),
        (Task.type, type),
        (Task.assignee_id, user.id if mine else assignee_id),
    ):
        if value is not None:
            query = query.where(column == value)
    if label_id is not None:
        query = query.where(Task.id.in_(select(TaskLabel.task_id).filter_by(label_id=label_id)))
    if search:
        search = search.strip()
        issue = search.upper().removeprefix("TF-")
        matching_id = int(issue) - 100 if issue.isascii() and issue.isdecimal() and len(issue) < 10 else -1
        query = query.where(
            or_(
                Task.title.icontains(search, autoescape=True),
                Task.description.icontains(search, autoescape=True),
                Task.id == matching_id,
            )
        )
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    ordering = {
        "board": Task.position,
        "newest": Task.created_at.desc(),
        "deadline": Task.due_date.asc().nulls_last(),
    }
    rows = db.scalars(query.order_by(ordering[sort], Task.id).offset((page - 1) * limit).limit(limit))
    return {"items": [task_record(db, task) for task in rows], "total": total, "page": page, "limit": limit}


@router.post("/projects/{pid}/tasks", status_code=201)
def create_task(pid: int, data: TaskCreate, db: DB, user: CurrentUser):
    project, _ = project_access(db, pid, user.id)
    lock_workspace(db, project.workspace_id)
    project, membership = project_access(db, pid, user.id)
    db.refresh(project)
    ensure_active(project)
    if membership.role == "developer" and (
        data.type != "Bug"
        or data.assignee_id is not None
        or data.status != "Backlog"
        or data.before_id is not None
    ):
        raise HTTPException(403, "Developers can report unassigned bugs in Backlog.")
    validate_dates(project.start_date, data.due_date)
    validate_assignee(db, project, data.assignee_id)
    task = Task(
        project_id=pid,
        reporter_id=user.id,
        **data.model_dump(exclude={"before_id", "label_ids"}),
        completed_at=now() if data.status == "Completed" else None,
    )
    db.add(task)
    db.flush()
    set_labels(db, task, project.workspace_id, data.label_ids)
    reorder(db, task, data.before_id)
    append_activity(db, task, user.id, "created", current=task.title)
    notify(db, task, task.assignee_id, f"You were assigned TF-{task.id + 100}")
    db.flush()
    return task_record(db, task)


@router.get("/tasks/{tid}")
def get_task(tid: int, db: DB, user: CurrentUser):
    task, _, _ = task_access(db, tid, user.id)
    return task_record(db, task)


@router.patch("/tasks/{tid}")
def edit_task(tid: int, data: TaskEdit, db: DB, user: CurrentUser):
    task, project, membership = lock_task(db, tid, user.id)
    changes = data.model_dump(exclude_unset=True, exclude={"before_id", "label_ids"})
    if membership.role == "developer" and (
        task.assignee_id != user.id
        or set(data.model_fields_set) - {"status", "before_id", "description", "effort"}
    ):
        raise HTTPException(403, "You cannot make this change.")
    if membership.role == "developer" and data.before_id is not None:
        task_access(db, data.before_id, user.id)
    previous_stage = task.status
    previous_assignee = task.assignee_id
    if "due_date" in changes:
        validate_dates(project.start_date, changes["due_date"])
    if "assignee_id" in changes:
        validate_assignee(db, project, changes["assignee_id"])
    for key, value in changes.items():
        previous = getattr(task, key)
        if previous == value:
            continue
        if key == "status":
            assign_status(task, value)
        else:
            setattr(task, key, value)
        append_activity(db, task, user.id, key, previous, value)
    if "label_ids" in data.model_fields_set:
        set_labels(db, task, project.workspace_id, data.label_ids)
    if previous_stage != task.status or "before_id" in data.model_fields_set:
        reorder(db, task, data.before_id)
    if previous_assignee != task.assignee_id:
        notify(db, task, task.assignee_id, f"You were assigned TF-{tid + 100}")
    elif previous_stage != task.status:
        notify(db, task, task.assignee_id, f"TF-{tid + 100} updated · {task.status}")
    db.flush()
    return task_record(db, task)


@router.delete("/tasks/{tid}", status_code=204)
def delete_task(tid: int, db: DB, user: CurrentUser):
    task, project, _ = lock_task(db, tid, user.id)
    project_access(db, project.id, user.id, "admin", "manager")
    db.delete(task)


@router.get("/tasks/{tid}/activity")
def activity(tid: int, db: DB, user: CurrentUser):
    task_access(db, tid, user.id)
    query = (
        select(Activity, User.name).join(User, Activity.actor_id == User.id).where(Activity.task_id == tid)
    )
    return [{**record(row), "actor": name} for row, name in db.execute(query.order_by(Activity.id.desc()))]


@router.get("/tasks/{tid}/comments")
def comments(tid: int, db: DB, user: CurrentUser):
    task_access(db, tid, user.id)
    query = select(Comment, User.name).join(User, Comment.author_id == User.id).where(Comment.task_id == tid)
    return [{**record(row), "author": name} for row, name in db.execute(query.order_by(Comment.id))]


@router.post("/tasks/{tid}/comments", status_code=201)
def create_comment(tid: int, data: CommentInput, db: DB, user: CurrentUser):
    task, _, _ = lock_task(db, tid, user.id)
    row = Comment(task_id=tid, author_id=user.id, body=data.body)
    db.add(row)
    append_activity(db, task, user.id, "commented")
    mention_people(db, task, user, data.body)
    db.flush()
    return {**record(row), "author": user.name}


def editable_comment(db, cid, user):
    row = db.get(Comment, cid)
    if not row:
        raise HTTPException(404, "Comment not found.")
    task, _, membership = lock_task(db, row.task_id, user.id)
    row = db.get(Comment, cid, populate_existing=True)
    if not row:
        raise HTTPException(404, "Comment not found.")
    if row.author_id != user.id and membership.role != "admin":
        raise HTTPException(403, "You cannot edit this comment.")
    return row, task


@router.patch("/comments/{cid}")
def edit_comment(cid: int, data: CommentInput, db: DB, user: CurrentUser):
    row, task = editable_comment(db, cid, user)
    previous_body = row.body
    row.body = data.body
    mention_people(db, task, user, data.body, previous_body)
    append_activity(db, task, user.id, "comment edited")
    db.flush()
    return record(row)


@router.delete("/comments/{cid}", status_code=204)
def delete_comment(cid: int, db: DB, user: CurrentUser):
    row, task = editable_comment(db, cid, user)
    append_activity(db, task, user.id, "comment deleted")
    db.delete(row)
