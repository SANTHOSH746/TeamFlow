"""Populate a development database with a realistic workspace."""

from datetime import timedelta
from itertools import cycle

from sqlalchemy import select, text

from .auth import passwords
from .core import SessionLocal, now, settings
from .models import (
    Comment,
    Label,
    Member,
    Notification,
    Project,
    ProjectMember,
    Task,
    TaskLabel,
    User,
    Workspace,
)
from .services import append_activity

DEMO_PASSWORD = "TeamFlowDemo!2026"
DEMO_DOMAIN = "teamflow.test"
DEMO_WORKSPACE = "Studio North"
PEOPLE = [
    ("Alex Morgan", "admin", "admin"),
    ("Samira Patel", "manager", "manager"),
    ("Maya Chen", "maya", "developer"),
    ("Jules Rivera", "jules", "developer"),
    ("Noah Williams", "noah", "developer"),
    ("Priya Shah", "priya", "developer"),
    ("Liam Brooks", "liam", "developer"),
]
PROJECTS = [
    {
        "name": "Platform Modernization",
        "description": "Improve deployment reliability and phase out legacy infrastructure.",
        "priority": "High",
        "status": "Active",
        "label": "infrastructure",
        "tasks": [
            ("Trace missing webhook deliveries", "Bug", "Critical", "In Progress"),
            ("Add read replicas for reporting", "Feature", "High", "To Do"),
            ("Document the production rollback process", "Task", "Medium", "Completed"),
            ("Move deploy jobs to reusable workflows", "Improvement", "High", "In Review"),
            ("Clean up abandoned feature flags", "Task", "Low", "Backlog"),
            ("Investigate intermittent database timeouts", "Bug", "Critical", "To Do"),
            ("Instrument the job queue with metrics", "Feature", "High", "Completed"),
            ("Add health checks to ingestion workers", "Task", "Medium", "To Do"),
            ("Fix duplicate invoice events", "Bug", "High", "Completed"),
            ("Record latency budgets for key endpoints", "Task", "Medium", "Backlog"),
            ("Run a database restore exercise", "Task", "High", "In Progress"),
            ("Reduce the container image size", "Improvement", "Low", "In Review"),
        ],
    },
    {
        "name": "Mobile Experience",
        "description": "Make onboarding and everyday workflows easier on smaller screens.",
        "priority": "Medium",
        "status": "Active",
        "label": "mobile",
        "tasks": [
            ("Simplify the mobile sign-in form", "Improvement", "High", "In Progress"),
            ("Fix the settings keyboard trap", "Bug", "High", "In Review"),
            ("Build a reusable date picker", "Feature", "Medium", "To Do"),
            ("Test the app on narrow Android devices", "Task", "Medium", "Completed"),
            ("Cache project lists for offline use", "Feature", "Medium", "Backlog"),
            ("Keep the page stable during image loading", "Bug", "Low", "Completed"),
            ("Review touch targets for key actions", "Task", "Medium", "In Progress"),
            ("Fix session recovery after device sleep", "Bug", "Critical", "To Do"),
            ("Support automatic theme selection", "Feature", "Low", "Backlog"),
            ("Improve empty workspace guidance", "Improvement", "Medium", "Completed"),
            ("Fix overlapping notification text", "Bug", "Medium", "Completed"),
            ("Prepare onboarding usability notes", "Task", "Low", "To Do"),
        ],
    },
    {
        "name": "Customer Portal",
        "description": "Give customers a clear place to submit requests and check their progress.",
        "priority": "High",
        "status": "Planned",
        "label": "customer-facing",
        "tasks": [
            ("Draft the support request workflow", "Task", "High", "Completed"),
            ("Add request status notifications", "Feature", "High", "Backlog"),
            ("Investigate missing attachment previews", "Bug", "Medium", "To Do"),
            ("Review export permissions for accounts", "Task", "High", "In Review"),
            ("Prototype a searchable help center", "Feature", "Medium", "In Progress"),
            ("Audit invite and registration emails", "Task", "Medium", "Completed"),
            ("Explain project access levels", "Improvement", "Low", "Backlog"),
            ("Fix timezone formatting in ticket history", "Bug", "Medium", "Completed"),
            ("Add an account audit trail", "Feature", "High", "Backlog"),
            ("Validate the portal on slow networks", "Task", "Medium", "To Do"),
            ("Improve focus after form submission", "Improvement", "Low", "In Review"),
            ("Define the attachment retention policy", "Task", "Medium", "In Progress"),
        ],
    },
]


def seed() -> bool:
    if settings.app_env != "development":
        raise SystemExit("Demo seeding requires APP_ENV=development.")
    timestamp = now()
    today = timestamp.date()
    with SessionLocal.begin() as db:
        # Keep simultaneous invocations from claiming the same demo accounts.
        db.execute(text("SELECT pg_advisory_xact_lock(1400397644)"))
        admin = db.scalar(select(User).filter_by(email=f"admin@{DEMO_DOMAIN}"))
        if admin:
            workspace = db.scalar(
                select(Workspace)
                .join(Member)
                .where(Member.user_id == admin.id, Workspace.name == DEMO_WORKSPACE)
            )
            if workspace:
                return False
            raise SystemExit("The demo admin email is already in use.")
        emails = {f"{login}@{DEMO_DOMAIN}" for _, login, _ in PEOPLE}
        if db.scalar(select(User.id).where(User.email.in_(emails)).limit(1)):
            raise SystemExit("A demo email is already in use.")

        workspace = Workspace(name=DEMO_WORKSPACE)
        users = [
            User(name=name, email=f"{login}@{DEMO_DOMAIN}", password_hash=passwords.hash(DEMO_PASSWORD))
            for name, login, _ in PEOPLE
        ]
        db.add_all([workspace, *users])
        db.flush()
        admin, manager, *developers = users
        db.add_all(
            Member(workspace_id=workspace.id, user_id=user.id, role=person[2])
            for user, person in zip(users, PEOPLE, strict=True)
        )
        assignees = cycle(developers)
        for number, definition in enumerate(PROJECTS):
            project = Project(
                workspace_id=workspace.id,
                manager_id=manager.id,
                name=definition["name"],
                description=definition["description"],
                priority=definition["priority"],
                status=definition["status"],
                start_date=today - timedelta(days=40 - 4 * number),
                deadline=today + timedelta(days=22 + 7 * number),
            )
            label = Label(workspace_id=workspace.id, name=definition["label"])
            db.add_all([project, label])
            db.flush()
            db.add_all(ProjectMember(project_id=project.id, user_id=user.id) for user in users)
            for position, (title, kind, priority, status) in enumerate(definition["tasks"]):
                developer = next(assignees)
                completed = (
                    timestamp - timedelta(days=(position + 3 * number) % 7) if status == "Completed" else None
                )
                due_date = today + timedelta(days=position - 3 + number)
                task = Task(
                    project_id=project.id,
                    reporter_id=manager.id,
                    assignee_id=developer.id,
                    title=title,
                    type=kind,
                    priority=priority,
                    status=status,
                    due_date=due_date,
                    description=f"{title}. Add validation notes to the issue before moving it to In Review.",
                    position=position,
                    effort=(position % 6 + 1) * 2,
                    completed_at=completed,
                    created_at=timestamp - timedelta(days=12 + position),
                )
                db.add(task)
                db.flush()
                db.add(TaskLabel(task_id=task.id, label_id=label.id))
                append_activity(db, task, manager.id, "created", current=title)
                if status != "Backlog":
                    append_activity(db, task, developer.id, "status", previous="Backlog", current=status)
                if position in (0, 3, 7):
                    comments = [
                        "I’ve reproduced this in staging and attached the details to the project notes.",
                        "The initial changes are ready for a second pass. Please check the acceptance criteria.",
                        "I added this to the release checklist so we can verify it alongside related work.",
                    ]
                    db.add(Comment(task_id=task.id, author_id=developer.id, body=comments[position % 3]))
                    append_activity(db, task, developer.id, "commented")
                if position < 2:
                    issue = f"TF-{task.id + 100}"
                    db.add_all(
                        [
                            Notification(
                                user_id=admin.id,
                                task_id=task.id,
                                message=f"{issue} moved to {status}",
                                read=position == 1,
                            ),
                            Notification(
                                user_id=developer.id, task_id=task.id, message=f"You were assigned {issue}"
                            ),
                        ]
                    )
    return True


if __name__ == "__main__":
    if seed():
        print(f"Created the {DEMO_WORKSPACE} demo workspace.")
    else:
        print(f"The {DEMO_WORKSPACE} demo workspace is already seeded.")
