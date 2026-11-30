# Deployment

## Docker host

Build both application images from their respective directories. On a Docker host, the provided Compose stack keeps the application and database on one private network and binds frontend and backend ports to loopback. Put a TLS reverse proxy such as Caddy or Nginx in front of port 5173. For a proxy on the host, route the public domain to `127.0.0.1:5173` and retain the browser's origin.

1. Set `APP_ENV=production` and `APP_ORIGIN=https://teamflow.example.com`.
2. Inject a random `JWT_SECRET` of at least 32 characters and a unique URL-safe `POSTGRES_PASSWORD`.
3. Start the stack with `docker compose up -d --build --wait`.
4. Verify `https://teamflow.example.com/api/v1/health`, register a user, and refresh their session over HTTPS.
5. Schedule PostgreSQL backups and test a restore into a separate database. Keep migration logs and run `alembic current` after upgrades.

Use a separate database and separate secrets for production. Run the demo seed on a development database. For a production release with several API replicas, run `alembic upgrade head` as one release task and start replicas with `uvicorn app.main:app --host 0.0.0.0 --port 8000`.

## Managed hosting

An example split deployment uses a managed PostgreSQL instance, a Docker-hosted FastAPI service on Render or Railway, and the Vite `dist/` assets on a static host. The application expects the frontend origin to proxy `/api/*` to FastAPI, including response cookies and request authorization headers. Configure that rewrite before the catch-all SPA rewrite to `index.html`. If the static host cannot proxy the path, serve both behind a custom reverse proxy. Do not redirect `/api/*` to a second browser origin.

| Component | Settings |
| --- | --- |
| PostgreSQL | Private connection, TLS according to the provider, backups enabled |
| Backend | Build from `backend/Dockerfile`. Set `DATABASE_URL` using `postgresql+psycopg://`, `APP_ENV=production`, exact public `APP_ORIGIN`, random `JWT_SECRET`, and port 8000 |
| Frontend | Build with `npm ci` and `npm run build` in `frontend/`. Publish `dist/` with SPA fallback and API proxy |
| Edge | HTTPS, trusted forwarded headers, body limits, and a shared limiter for authentication endpoints |

Disable public access to direct backend endpoints if the host supports private origin routing. When a trusted proxy must forward client IPs, configure Uvicorn's trusted proxy addresses and have the edge replace untrusted forwarded headers. The default in-process limiter may share one bucket across clients behind the same proxy.

Confirm frontend routes survive refresh and the app can sign in, rehydrate a session, and log out. Use the [OpenAPI route inventory](api-documentation.md) when configuring observability or edge rules.

## Builds behind a custom CA

If your build network uses a custom trusted certificate, supply a PEM bundle through BuildKit's optional `teamflow_build_ca` build secret. Both images consume it during dependency installation. For Compose, add the following overlay and pass it after `-f docker-compose.yml`.

```yaml
services:
  backend:
    build:
      secrets: [teamflow_build_ca]
  frontend:
    build:
      secrets: [teamflow_build_ca]
secrets:
  teamflow_build_ca:
    file: /path/to/trusted-ca-bundle.pem
```
