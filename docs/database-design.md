# Database design

The [README](../README.md#stack-and-architecture) defines the relationships in a Mermaid ER diagram. The SQLAlchemy definitions are in [models.py](../backend/app/models.py). The Alembic revision records the deployable schema so an empty PostgreSQL database can be initialized without importing model metadata as DDL during application startup.

| Table | Purpose and integrity |
| --- | --- |
| `users` | Unique canonical email, display name, Argon2 password hash |
| `workspaces` | Workspace identity shared by projects, labels, invitations, and members |
| `workspace_members` | Unique workspace and user pair. A constraint limits the valid roles |
| `workspace_invitations` | Unique digest, workspace, target role, expiry, and used state |
| `projects` | References a workspace and manager. Project deadlines and manager eligibility are validated on write |
| `project_members` | Unique project and user pair. The service verifies workspace membership |
| `tasks` | References a project, reporter, and optional assignee. State and completion timestamp have database checks |
| `comments` | References a task and the author of the comment |
| `labels` | Workspace-specific names with a uniqueness constraint |
| `task_labels` | Unique task and label pair. Assignment requires both records to share a workspace |
| `activity_logs` | Issue event, actor, timestamp, previous value, and current value |
| `notifications` | Recipient, issue, read state, and optional unique deduplication key |
| `refresh_tokens` | Unique token digest, user, session family, expiry, and revocation state |

Primary keys and unique constraints are backed by indexes. Additional indexes support workspace project lists, issue lists by project or assignee, user membership and notifications, activity and comments by issue, and token-family lookups. Purely dependent records, such as comments and activity under an issue, cascade on deletion. Projects normally move to Archived, which retains their records. Account deletion is outside the current scope.

Workspace, project, and issue access is determined from relationships on every request. Permission and assignment checks run before destructive edits. Multi-table membership, issue, session, comment, and notification operations share a transaction. The issue ordering lock also coordinates assignment changes with membership removal.

Timestamps are stored as UTC values. User-supplied project and issue dates are calendar dates. An issue due date may represent overdue work, so validation checks its relation to the project start date rather than requiring a future date.
