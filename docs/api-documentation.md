# REST API

Every application endpoint uses the `/api/v1` prefix. The default local base is `http://localhost:8000/api/v1`. The generated [Swagger UI](http://localhost:8000/docs) and [OpenAPI JSON](http://localhost:8000/openapi.json) show exact endpoint schemas and parameters.

| Area | Method and path |
| --- | --- |
| Health | `GET /health` |
| Sessions | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` |
| Profile | `GET /users/me`, `PATCH /users/me` |
| Workspaces | `GET /workspaces`, `POST /workspaces`, `PATCH /workspaces/{wid}` |
| Workspace members | `GET /workspaces/{wid}/members`, `PATCH /workspaces/{wid}/members/{uid}`, `DELETE /workspaces/{wid}/members/{uid}` |
| Invitations | `POST /workspaces/{wid}/invitations`, `POST /workspaces/join` |
| Projects | `GET /projects`, `POST /projects`, `GET /projects/{pid}`, `PATCH /projects/{pid}` |
| Project members | `GET /projects/{pid}/members`, `POST /projects/{pid}/members/{uid}`, `DELETE /projects/{pid}/members/{uid}` |
| Issues | `GET /tasks`, `POST /projects/{pid}/tasks`, `GET /tasks/{tid}`, `PATCH /tasks/{tid}`, `DELETE /tasks/{tid}` |
| Comments | `GET /tasks/{tid}/comments`, `POST /tasks/{tid}/comments`, `PATCH /comments/{cid}`, `DELETE /comments/{cid}` |
| Activity | `GET /tasks/{tid}/activity` |
| Labels | `GET /labels`, `POST /labels` |
| Notifications | `GET /notifications`, `PATCH /notifications/{nid}?read=false` |
| Analytics | `GET /analytics` |

Send JSON bodies and `Authorization: Bearer <access_token>` on protected calls. Login and registration return a user record and an access token, and set the HttpOnly refresh cookie. Refresh and logout require `X-TeamFlow-CSRF: 1` and an `Origin` matching the configured application URL.

Project and issue list endpoints use `workspace_id`. Task list filters include `project_id`, `status`, `priority`, `type`, `label_id`, `assignee_id`, `mine`, and `search`. Use `sort=board`, `sort=newest`, or `sort=deadline`. Paginated results return `items`, `total`, `page`, and `limit`.

Archive a project by setting `status` to `Archived`. To move a card, patch its issue with `status` and an optional integer `before_id`. Use an email mention in the form `@name@example.com` in a comment to notify a user who can access the issue.

Successful calls return records, lists, paginated results, or 204 for empty mutations. Errors use a `detail` field. Validation errors contain field-level `loc`, `msg`, and `type` entries. Expired sessions return 401, disallowed actions return 403, out-of-scope resources return 404, and conflicts such as duplicate email registration return 409.
