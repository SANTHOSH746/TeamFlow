# TeamFlow

TeamFlow is a project and issue tracker for software teams. It brings project milestones, bug reports, assignments, and progress into a shared workspace so teams can see what needs attention and who owns it.

## What you can do

- Create or join a workspace through a time-limited invitation, switch workspaces, and manage members and roles.
- Plan projects, set deadlines and priorities, manage project membership, and track completion.
- File bugs and other issues, assign owners and labels, filter issue lists, and move cards on a persistent Kanban board.
- Discuss issues with comments and mentions, inspect changes in the activity history, and receive assignment, status, and deadline notifications.
- Track completion, workload, overdue issues, and personal assignments with database-backed dashboards.
- Switch light and dark themes, collapse the navigation, and update your profile.

## Stack and architecture

| Layer | Technologies |
| --- | --- |
| Web | React, JavaScript, Vite, Tailwind CSS, React Router, Redux Toolkit, Axios, Recharts, Lucide, dnd-kit |
| API | Python 3.12, FastAPI, Uvicorn, Pydantic 2, SQLAlchemy 2, PyJWT, Argon2 |
| Data | PostgreSQL 16, Alembic, psycopg |
| Quality and delivery | Pytest, HTTPX, Vitest, React Testing Library, Ruff, ESLint, Prettier, Docker Compose, GitHub Actions |

```mermaid
flowchart LR
  UI["React web app"] -->|"REST /api/v1"| API["FastAPI routes and validation"]
  API --> Services["Authorization and domain services"]
  Services --> Repositories["Repository queries and SQLAlchemy"]
  Repositories --> PG[("PostgreSQL")]
  Reminders["Deadline reminder job"] --> PG
  Migrations["Alembic migrations"] --> PG
```

```mermaid
erDiagram
  WORKSPACES ||--o{ WORKSPACE_MEMBERS : has
  USERS ||--o{ WORKSPACE_MEMBERS : joins
  WORKSPACES ||--o{ WORKSPACE_INVITATIONS : issues
  WORKSPACES ||--o{ PROJECTS : owns
  USERS ||--o{ PROJECTS : manages
  PROJECTS ||--o{ PROJECT_MEMBERS : has
  USERS ||--o{ PROJECT_MEMBERS : joins
  PROJECTS ||--o{ TASKS : tracks
  USERS ||--o{ TASKS : reports
  USERS |o--o{ TASKS : assigned
  TASKS ||--o{ COMMENTS : has
  USERS ||--o{ COMMENTS : writes
  WORKSPACES ||--o{ LABELS : defines
  TASKS ||--o{ TASK_LABELS : tagged
  LABELS ||--o{ TASK_LABELS : applied
  TASKS ||--o{ ACTIVITY_LOGS : records
  USERS ||--o{ ACTIVITY_LOGS : acts
  TASKS ||--o{ NOTIFICATIONS : triggers
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ REFRESH_TOKENS : owns
```

## Run locally with Docker

1. Install Docker Desktop or Docker Engine with BuildKit and Compose v2.
2. In the repository root, copy the example configuration. In PowerShell run `Copy-Item .env.example .env`. In Bash run `cp .env.example .env`.
3. Edit `.env`. Replace `POSTGRES_PASSWORD` and `JWT_SECRET` with distinct, locally generated values. Use URL-safe characters for the database password and at least 32 characters for the JWT secret. Compose constructs its PostgreSQL connection URL from `POSTGRES_PASSWORD`; `DATABASE_URL` is used for the direct launch described below.

```sh
docker compose up --build
```

The backend runs migrations on startup after PostgreSQL becomes healthy. Open [TeamFlow](http://localhost:5173), [Swagger UI](http://localhost:8000/docs), or the [API health endpoint](http://localhost:8000/api/v1/health). The development origin is `http://localhost:5173`. If you change `FRONTEND_PORT`, set `APP_ORIGIN` to the matching URL.

Use `docker compose stop` to stop the services and `docker compose start` to resume them. The named database volume preserves records. To run migrations explicitly against a running stack, use `docker compose exec backend alembic upgrade head`.

### Demo data

With the development stack running, seed the Studio North workspace.

```sh
docker compose exec backend python -m app.seed
```

| Role | Login |
| --- | --- |
| Admin | `admin@teamflow.test` |
| Project manager | `manager@teamflow.test` |
| Developer | `maya@teamflow.test` |
| Other developers | `jules@teamflow.test`, `noah@teamflow.test`, `priya@teamflow.test`, `liam@teamflow.test` |

The demo password is `TeamFlowDemo!2026`. The seed command requires `APP_ENV=development` and can be rerun on the same database.

## Run directly without Docker

Install Python 3.12, [uv](https://docs.astral.sh/uv/getting-started/installation/), Node.js 22.12+, and PostgreSQL 16. Open `psql -U postgres` and create a role and database for local development.

```sql
CREATE ROLE teamflow LOGIN PASSWORD '<replace-with-your-local-password>';
CREATE DATABASE teamflow OWNER teamflow;
```

Set `DATABASE_URL`, `JWT_SECRET`, `APP_ORIGIN`, and `APP_ENV` in the root `.env` file. Use a connection string in the form `postgresql+psycopg://teamflow:<encoded-password>@localhost:5432/teamflow`. Percent-encode URL-reserved characters in the password.

In one PowerShell or Bash terminal, start the backend from the repository root.

```sh
cd backend
uv sync --locked
uv run alembic upgrade head
uv run python -m app.seed
uv run uvicorn app.main:app --reload --port 8000
```

In a second terminal, start the frontend from the repository root.

```sh
cd frontend
npm ci
npm run dev
```

The Vite development server proxies `/api/` to port 8000. If the API runs elsewhere, set `TEAMFLOW_API_TARGET` before starting Vite. In PowerShell use `$env:TEAMFLOW_API_TARGET = 'http://127.0.0.1:8001'`. In Bash use `export TEAMFLOW_API_TARGET=http://127.0.0.1:8001`.

## Test and build

Create a separate PostgreSQL test database as an administrative user with `CREATE DATABASE teamflow_test OWNER teamflow;`. Set `TEST_DATABASE_URL` to its connection string. The test runner uses isolated schemas within that database.

```powershell
$env:TEST_DATABASE_URL = 'postgresql+psycopg://teamflow:<encoded-password>@localhost:5432/teamflow_test'
cd backend
uv sync --locked
uv run ruff check .
uv run pytest --cov=app --cov-report=term-missing --cov-report=xml
```

In Bash, set the same variable with `export TEST_DATABASE_URL='…'`. Frontend checks run from the repository root with the following commands in either shell.

```sh
cd frontend
npm ci
npm run lint
npm test
npm run build
```

GitHub Actions runs these checks on pushes and pull requests and verifies Alembic upgrade, metadata consistency, and downgrade. See [Implementation status](IMPLEMENTATION_STATUS.md) for measured local results.

## Repository layout

```text
TeamFlow/
├── .github/workflows/ci.yml
├── backend/
│   ├── alembic/               PostgreSQL migrations
│   ├── app/
│   │   ├── api/               Workspace, project, issue and reporting routes
│   │   ├── auth.py            Credentials and sessions
│   │   ├── core.py            Configuration and database sessions
│   │   ├── models.py          SQLAlchemy table mappings
│   │   ├── repositories.py    Scoped queries and row serialization
│   │   ├── schemas.py         Validated request definitions
│   │   └── services.py        Shared domain rules and reminders
│   └── tests/                 PostgreSQL-backed API tests
├── frontend/
│   └── src/                   Pages, components, API client and session store
├── docs/
├── docker-compose.yml
├── .env.example
└── IMPLEMENTATION_STATUS.md
```

## Engineering notes

- [Architecture and design choices](docs/architecture.md)
- [Relational model](docs/database-design.md)
- [REST API reference](docs/api-documentation.md)
- [Authentication and authorization](docs/security.md)
- [Deployment](docs/deployment.md)
- [Interview questions and project description](docs/interview.md)

## Known limitations and future work

- Team invitations are shareable links and reminders are in-app. Hosted email delivery, SSO, and external notification channels are future integrations.
- The deadline job runs in the API process and uses the database to deduplicate reminders. High-volume deployments can move scheduling to a dedicated worker.
- The built-in authentication limiter is per process. Configure a trusted production edge and shared limiter for horizontally scaled deployments.
- Workspace analytics aggregate the matching rows in the API process. High-volume workspaces can move aggregation to SQL and precompute time series.
- Individual access JWTs expire naturally. Revoking a refresh session prevents new access tokens and leaves existing access tokens valid for up to 10 minutes.

See [Deployment](docs/deployment.md) for HTTPS, same-origin routing, secret configuration, and PostgreSQL backup requirements.
