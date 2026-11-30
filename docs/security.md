# Security

## Sessions and credentials

- Passwords are hashed with Argon2. The API returns only public account fields.
- The client keeps access JWTs in memory. JWTs expire after ten minutes and are checked against the fixed issuer and allowed signing algorithm.
- The refresh token is a cryptographically random credential stored as a digest in PostgreSQL. The browser receives it in a path-scoped HttpOnly, SameSite Strict cookie. Production enables the Secure attribute.
- Refresh rotates the credential within its session family. A database lock serializes rotations and logout. Replay of a revoked token revokes the family. Logout also revokes the family and removes the browser's cookie.
- Refresh and logout enforce the origin and a custom CSRF header. The API's browser CORS configuration admits the configured frontend origin.
- Registration, login, and refresh have an in-process request rate limit. An edge rate limit is useful in production, particularly across replicas and behind a reverse proxy.

## Workspace isolation

Routes determine the caller's effective role from the verified user and their current workspace membership. Resource lookup traces a task to its project and workspace. A role or workspace ID sent by the browser never establishes permission on its own.

| Role | Access |
| --- | --- |
| Admin | Manage workspace settings, invitations, members and roles. Manage projects and issues in the workspace |
| Project manager | Manage projects, deadlines, memberships, assignments, and project issues in the workspace |
| Developer | See member projects. Read issues they report or are assigned, move assigned issues, file bugs, and discuss issues they can access |

Only comment authors and administrators can edit or delete comments. Workspace invitations must be used by an authenticated account and expire after three days. Their random credential is stored as a digest and invalidated after successful use.

Input validation constrains values and string lengths. ORM operations use parameterized queries. Constraint violations and unexpected database errors are logged with safe API messages. Public responses exclude password hashes, token digests, and internal database details.

## Deployment

Inject database credentials and JWTs through environment configuration from a secret store. Match the public origin exactly and use HTTPS. Configure trusted proxy addresses explicitly before relying on forwarded client IPs. Restrict access to the backend port and keep PostgreSQL private. See [Deployment](deployment.md).
