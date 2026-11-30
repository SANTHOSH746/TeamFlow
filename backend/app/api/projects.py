from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select

from ..auth import CurrentUser
from ..core import DB
from ..models import Project, ProjectMember, Task
from ..repositories import projects_for, record
from ..schemas import ProjectCreate, ProjectEdit
from ..services import (
    is_project_member,
    issue_query_for_user,
    lock_workspace,
    project_access,
    require_membership,
    validate_dates,
    validate_manager,
)

router = APIRouter()


def project_details(db, project, user, membership):
    query = select(Task.status, func.count()).where(Task.project_id == project.id).group_by(Task.status)
    counts = dict(db.execute(issue_query_for_user(query, membership.role, user.id)).all())
    total = sum(counts.values())
    return {
        **record(project),
        "task_count": total,
        "progress": round(100 * counts.get("Completed", 0) / total) if total else 0,
    }


@router.get("/projects")
def list_projects(workspace_id: int, db: DB, user: CurrentUser):
    membership = require_membership(db, workspace_id, user.id)
    return [
        project_details(db, p, user, membership)
        for p in db.scalars(projects_for(workspace_id, user.id, membership.role).order_by(Project.id))
    ]


def add_member(db, project, uid):
    require_membership(db, project.workspace_id, uid)
    if not is_project_member(db, project.id, uid):
        db.add(ProjectMember(project_id=project.id, user_id=uid))


@router.post("/projects", status_code=201)
def create_project(workspace_id: int, data: ProjectCreate, db: DB, user: CurrentUser):
    require_membership(db, workspace_id, user.id, "admin", "manager")
    lock_workspace(db, workspace_id)
    require_membership(db, workspace_id, user.id, "admin", "manager")
    values = data.model_dump(exclude={"member_ids", "manager_id"})
    project = Project(workspace_id=workspace_id, manager_id=data.manager_id or user.id, **values)
    validate_manager(db, project)
    validate_dates(project.start_date, project.deadline)
    db.add(project)
    db.flush()
    for uid in {*data.member_ids, project.manager_id}:
        add_member(db, project, uid)
    return record(project)


@router.get("/projects/{pid}")
def get_project(pid: int, db: DB, user: CurrentUser):
    project, membership = project_access(db, pid, user.id)
    return project_details(db, project, user, membership)


@router.patch("/projects/{pid}")
def change_project(pid: int, data: ProjectEdit, db: DB, user: CurrentUser):
    project, _ = project_access(db, pid, user.id, "admin", "manager")
    lock_workspace(db, project.workspace_id)
    project_access(db, pid, user.id, "admin", "manager")
    db.refresh(project)
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(project, key, value)
    validate_manager(db, project)
    validate_dates(project.start_date, project.deadline)
    add_member(db, project, project.manager_id)
    db.flush()
    return record(project)


@router.get("/projects/{pid}/members")
def project_members(pid: int, db: DB, user: CurrentUser):
    project_access(db, pid, user.id)
    return list(db.scalars(select(ProjectMember.user_id).filter_by(project_id=pid)))


@router.post("/projects/{pid}/members/{uid}", status_code=204)
def add_project_member(pid: int, uid: int, db: DB, user: CurrentUser):
    project, _ = project_access(db, pid, user.id, "admin", "manager")
    lock_workspace(db, project.workspace_id)
    project_access(db, pid, user.id, "admin", "manager")
    add_member(db, project, uid)


@router.delete("/projects/{pid}/members/{uid}", status_code=204)
def remove_project_member(pid: int, uid: int, db: DB, user: CurrentUser):
    project, _ = project_access(db, pid, user.id, "admin", "manager")
    lock_workspace(db, project.workspace_id)
    project_access(db, pid, user.id, "admin", "manager")
    db.refresh(project)
    assignment = db.scalar(select(Task.id).filter_by(project_id=pid, assignee_id=uid).limit(1))
    if project.manager_id == uid or assignment:
        raise HTTPException(409, "Reassign this member's work before removing them.")
    membership = db.scalar(select(ProjectMember).filter_by(project_id=pid, user_id=uid))
    if membership:
        db.delete(membership)
