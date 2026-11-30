# Portfolio and interview notes

## Resume entry

Built TeamFlow, a full-stack issue tracker with React, FastAPI, and PostgreSQL. Implemented workspace permissions, rotating refresh sessions, a persistent Kanban board, and database-backed analytics. Added PostgreSQL integration tests, Docker Compose, and GitHub Actions CI.

## Interview questions

**Why did you choose FastAPI and PostgreSQL?**

FastAPI uses type-annotated Pydantic models for request validation and generates OpenAPI documentation from the same routes. PostgreSQL gives us row locks and relational constraints for operations that must be correct under concurrent use, including refresh rotation, membership changes, board ordering, and deduplicated notifications.

**How is one workspace isolated from another?**

The backend resolves the user from its access token and looks up their current membership. Project access checks the project’s workspace, and issue access inherits that scope. List and analytics queries apply the same scope before counting or serializing records. Tests use users in separate workspaces to exercise denial paths.

**What happens when someone drags an issue to another lane?**

The board updates immediately and sends a status and optional destination issue ID. The API checks permissions, locks the workspace row, updates the issue and position, records activity, and commits together. An error restores the board and displays the error. Completion timestamps are set upon completion and cleared upon reopening.

**How do refresh rotation and logout work?**

The browser holds an HttpOnly refresh cookie and an in-memory access JWT. The server stores only a digest of the refresh credential. It revokes the used credential and creates its successor under the session family lock. Replay or logout revokes the session family. Issued access tokens expire within ten minutes.

**Why use a database sequence for issue identifiers?**

Every insert receives a unique database primary key. Formatting that key as `TF-…` avoids choosing an ID by counting rows, which would race when multiple issues are created concurrently.

**How do you prevent repeated reminders?**

The job inserts a notification with a deterministic key based on issue, assignee, and due date. PostgreSQL’s uniqueness check and conflict clause make retries and overlap safe.

**How are the dashboard totals derived?**

The API scopes rows to the workspace and role, then groups visible issues by state, priority, assignee, and completion date. It compares open issue due dates with the current UTC date to find overdue work. Archived projects are excluded from workspace totals.

**Why test against PostgreSQL?**

The implementation relies on PostgreSQL row locks, foreign keys, and conflict handling. HTTPX integration tests exercise the real API using a separate PostgreSQL database and an isolated schema. Frontend tests exercise reactions to UI actions and asynchronous API results with React Testing Library.
