import secrets
from datetime import timedelta

from fastapi import APIRouter, HTTPException
from sqlalchemy import delete, select

from ..auth import CurrentUser, digest
from ..core import DB, now, settings
from ..models import Invitation, Label, Member, Project, ProjectMember, Task, User, Workspace
from ..repositories import record
from ..schemas import LabelInput, Named, RoleInput, TokenInput
from ..services import append_activity, lock_workspace, require_membership

router = APIRouter()


@router.get("/workspaces")
def workspaces(db: DB, user: CurrentUser):
    query = (
        select(Workspace, Member.role).join(Member).where(Member.user_id == user.id).order_by(Workspace.id)
    )
    return [{**record(workspace), "role": role} for workspace, role in db.execute(query)]


@router.post("/workspaces", status_code=201)
def create_workspace(data: Named, db: DB, user: CurrentUser):
    workspace = Workspace(name=data.name)
    db.add(workspace)
    db.flush()
    db.add(Member(workspace_id=workspace.id, user_id=user.id, role="admin"))
    return {**record(workspace), "role": "admin"}


@router.patch("/workspaces/{wid}")
def rename_workspace(wid: int, data: Named, db: DB, user: CurrentUser):
    require_membership(db, wid, user.id, "admin")
    workspace = db.get(Workspace, wid)
    workspace.name = data.name
    db.flush()
    return record(workspace)


@router.get("/workspaces/{wid}/members")
def members(wid: int, db: DB, user: CurrentUser):
    require_membership(db, wid, user.id)
    query = select(Member, User).join(User).where(Member.workspace_id == wid).order_by(User.name)
    return [
        {"id": person.id, "name": person.name, "email": person.email, "role": membership.role}
        for membership, person in db.execute(query)
    ]


def editable_membership(db, wid, actor, uid):
    require_membership(db, wid, actor, "admin")
    lock_workspace(db, wid)
    require_membership(db, wid, actor, "admin")
    if actor == uid:
        raise HTTPException(400, "Another admin must update your membership.")
    return require_membership(db, wid, uid)


def manages_project(db, wid, uid):
    return db.scalar(select(Project.id).filter_by(workspace_id=wid, manager_id=uid).limit(1))


@router.patch("/workspaces/{wid}/members/{uid}")
def edit_member(wid: int, uid: int, data: RoleInput, db: DB, user: CurrentUser):
    membership = editable_membership(db, wid, user.id, uid)
    if data.role == "developer" and manages_project(db, wid, uid):
        raise HTTPException(409, "Reassign this member's projects first.")
    membership.role = data.role
    return {"role": data.role}


@router.delete("/workspaces/{wid}/members/{uid}", status_code=204)
def remove_member(wid: int, uid: int, db: DB, user: CurrentUser):
    membership = editable_membership(db, wid, user.id, uid)
    if manages_project(db, wid, uid):
        raise HTTPException(409, "Reassign this member's projects first.")
    projects = select(Project.id).filter_by(workspace_id=wid)
    for task in db.scalars(select(Task).where(Task.project_id.in_(projects), Task.assignee_id == uid)):
        task.assignee_id = None
        append_activity(db, task, user.id, "assignee_id", previous=uid)
    db.execute(
        delete(ProjectMember).where(ProjectMember.project_id.in_(projects), ProjectMember.user_id == uid)
    )
    db.delete(membership)


@router.post("/workspaces/{wid}/invitations", status_code=201)
def invite(wid: int, data: RoleInput, db: DB, user: CurrentUser):
    require_membership(db, wid, user.id, "admin")
    raw = secrets.token_urlsafe(32)
    expiry = now() + timedelta(days=3)
    db.add(Invitation(workspace_id=wid, digest=digest(raw), expires_at=expiry, role=data.role))
    return {"url": f"{settings.app_origin}/join?token={raw}", "expires_at": expiry}


@router.post("/workspaces/join")
def join(data: TokenInput, db: DB, user: CurrentUser):
    invite = db.scalar(select(Invitation).filter_by(digest=digest(data.token)).with_for_update())
    if not invite or invite.used or invite.expires_at <= now():
        raise HTTPException(400, "This invitation is invalid or expired.")
    lock_workspace(db, invite.workspace_id)
    if db.scalar(select(Member.id).filter_by(workspace_id=invite.workspace_id, user_id=user.id)):
        raise HTTPException(409, "You are already a member.")
    invite.used = True
    db.add(Member(workspace_id=invite.workspace_id, role=invite.role, user_id=user.id))
    return {"workspace_id": invite.workspace_id}


@router.get("/labels")
def labels(workspace_id: int, db: DB, user: CurrentUser):
    require_membership(db, workspace_id, user.id)
    return [
        record(label)
        for label in db.scalars(select(Label).filter_by(workspace_id=workspace_id).order_by(Label.name))
    ]


@router.post("/labels", status_code=201)
def create_label(workspace_id: int, data: LabelInput, db: DB, user: CurrentUser):
    require_membership(db, workspace_id, user.id, "admin", "manager")
    label = Label(workspace_id=workspace_id, name=data.name)
    db.add(label)
    db.flush()
    return record(label)
