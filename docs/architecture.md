# Architecture

TeamFlow uses a modular monolith. Feature routers own the HTTP contract, Pydantic validates inputs, shared services enforce domain rules, and SQLAlchemy repositories scope queries. FastAPI generates the OpenAPI contract from route definitions and validated types. This keeps API behavior, validation, and documentation near each other while one process remains sufficient for a small team.

PostgreSQL supplies transactions, foreign keys, unique constraints, row locks, and an atomic conflict path for deadline reminders. These properties matter when users move issues concurrently, accept an invite twice, or refresh a session from multiple requests.

## Request flow

1. The React router loads a page scoped to the selected workspace. Redux holds the signed-in user's identity. The Axios client keeps the short-lived access token in memory and restores a session through the refresh endpoint after a reload.
2. FastAPI verifies the bearer token and opens a database session. Feature routes use membership and resource access helpers before operating on a project or issue.
3. Domain operations update related records, such as an issue and its activity history, inside the same transaction.
4. The API returns JSON. The UI shows loading, empty, validation, or API error states as appropriate. The board updates optimistically and restores the prior state if its mutation fails.

Vite forwards `/api/` in development. The production image uses Nginx to serve the built single-page app and proxy API requests on the same origin.

## Issue ordering and state

The public identifier is derived from the PostgreSQL-issued primary key. The sequence produces distinct IDs under concurrent inserts. TeamFlow does not recycle IDs or guarantee a gapless series.

Mutations that affect board ordering or assignment serialize on the workspace row. A move takes a target status and optionally an issue to place before. The service verifies that the target is in the destination column, then writes the new order. A move into Completed sets the completion timestamp. A move out clears it. A database check constraint guards against a timestamp and status mismatch.

Workspace role, project membership, and issue assignment determine which edits are permitted. Managers and administrators can assign project members. Developers can move issues assigned to them and file unassigned bugs in their projects.

## Analytics

The API selects visible projects and issues before aggregating. Completion rate is completed issues divided by total issues. Overdue count includes open issues with a due date before the current UTC date. The workload chart counts pending assignments. The weekly trend groups currently completed issues by their completion date for the last seven UTC days. Reopening an issue removes its completion from that trend. Workspace and personal dashboards omit archived projects from totals. The project view can show an archived project's historical data.

## Verification

Backend tests use HTTPX and FastAPI to exercise request validation, authorization, transactions, and API behavior against a separate PostgreSQL test database. Test schemas are isolated from development data. Frontend tests exercise forms and routes with React Testing Library and Vitest. CI runs both suites, uploads backend coverage, checks migration upgrade and rollback, and builds the frontend.
