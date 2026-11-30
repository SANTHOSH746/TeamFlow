# Implementation status

## Completed features

- Account registration, login, refresh rotation and revocation, profile management, and protected routes.
- Workspace switching, invitation links, member roles, project membership, project archiving, and workspace-level authorization.
- Issue creation, assignment, labels, filters, pagination, editing, and deletion. The Kanban board saves order and state and restores the prior display after a failed request.
- Issue comments, activity history, mentions, assignment and status notifications, read states, and deduplicated deadline reminders.
- Workspace, project, and personal views backed by PostgreSQL. Theme controls, responsive layout, browser routing, and accessible forms.
- Development-only demo seed, Alembic migrations, Docker image definitions, Compose, GitHub Actions, and developer documentation.

## Verification

- PostgreSQL migration upgrade, rollback, reapply, and metadata checks passed. Repeated demo seed runs preserved the Studio North workspace, seven accounts, three projects, and 36 issues.
- Backend verification measured 15 passing tests and 96% statement coverage against PostgreSQL. Frontend verification passed 11 tests, ESLint, Prettier, and the production build. Ruff passed for the backend. npm audit found zero advisories.
- The final Compose build produced both images from their lockfiles. PostgreSQL, FastAPI, and Nginx all became healthy. The managed build network required the trusted CA overlay documented in the deployment guide.
- The Compose smoke workflow verified deep links, login, real analytics, issue creation and completion, refresh rotation, and logout. Issue status survived both service restart and replacement of the application containers.
- Chromium automation verified the landing page, demo login, dashboard, issue creation, dragging a card to In Progress, persistence on page reload, comments, dark mode, and the mobile sidebar controls. A second browser flow verified registration, workspace creation, invitation acceptance as a developer, project membership, assignment, My Tasks, and the assignment notification.

## Technical decisions and limitations

- A modular FastAPI API and React client share a single PostgreSQL database. Vite and Nginx proxy the same-origin `/api/` path.
- Backend permissions use current workspace membership. Board order and changes to issue activity commit together.
- Tests run against a separate PostgreSQL database with an isolated schema. Deployment guides cover HTTPS, secret injection, and external hosting.
- Invitations are shareable links. Notifications are in-app, and the reminder job runs within the API process.
- The rate limiter is per API process. Multi-replica deployments should configure edge rate limiting.
- Already issued access JWTs remain valid until expiration, up to ten minutes after refresh session revocation.

## Pending external verification

- The repository includes a GitHub Actions workflow and hosting instructions. A run on GitHub and a hosted deployment are pending.
- Pytest emitted an upstream Starlette/AnyIO deprecation warning. The managed Chrome preview relay was unavailable, so the rendered browser checks ran with headless Chromium against the Compose stack.

See the [README](README.md) for run commands, demo accounts, and links to the deployment and interview notes.
