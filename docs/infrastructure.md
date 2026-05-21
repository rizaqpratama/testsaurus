# Infrastructure

This document describes the current repository infrastructure and deployment-oriented wiring.

## Docker Compose

Current `docker-compose.yml` defines:

- `postgres`
- `backend`
- `frontend`
- `docs-site`

### PostgreSQL

Current compose configuration:

- image: `pgvector/pgvector:0.8.2-pg18-trixie`
- container port: `5432`
- host port: `5433`
- database: `testsaurus`
- user: `testsaurus_dev`

The compose file stores data in the `postgres_data` volume.

### Backend

The backend service:

- builds from `backend/Dockerfile`
- reads env values from root `.env`
- connects to the `postgres` compose service
- expects S3 connectivity from configured env values
- exposes `${BACKEND_PORT}`

### Frontend

The frontend service:

- builds from `frontend/Dockerfile`
- reads env values from root `.env`
- exposes `${FRONTEND_PORT}`
- bakes `NEXT_PUBLIC_API_URL` at build time via `build.args`

Current auth envs used by the frontend container are:

- `APP_BASE_URL`
- `AUTH0_DOMAIN`
- `AUTH0_AUDIENCE`
- `AUTH0_CLIENT_ID`
- `AUTH0_CLIENT_SECRET`
- `AUTH0_SECRET`

### Docs Site

`docs-site` builds the Docusaurus documentation site and mounts `./docs` read-only into the container.

### Networks

Current compose networking:

- default internal network
- external network: `minio_minionetwork`

If that external network does not exist on the host, compose startup for dependent services will fail until it is created or the compose file is adjusted.

## Ports

Current exposed ports:

| Service | Host port | Container port |
|---|---|---|
| PostgreSQL | `5433` | `5432` |
| Frontend | `${FRONTEND_PORT}` | `${FRONTEND_PORT}` |
| Backend | `${BACKEND_PORT}` | `${BACKEND_PORT}` |
| Docs site | `3005` | `80` |

## Environment Variables

### Root `.env.example`

The root `.env.example` is the current env reference for compose-driven deployments.

Important groups:

- General: `NODE_ENV`, `FRONTEND_PORT`, `BACKEND_PORT`, `FRONTEND_URL`
- Database: `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`
- Storage: `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION`
- AI: `GOOGLE_API_KEY`
- Tracing: `LANGSMITH_TRACING`, `LANGSMITH_ENDPOINT`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`
- Cucumber import: `CUCUMBER_ACCESS_TOKEN`, `CUCUMBER_CLIENT_ID`, `CUCUMBER_UID`
- Shared Auth0 API config: `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`
- Jira / Confluence: `JIRA_BASE_URL`, `JIRA_USER_EMAIL`, `JIRA_API_TOKEN`, `CONFLUENCE_BASE_URL`
- Frontend Auth0 session: `APP_BASE_URL`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`

### Frontend local env

For standalone frontend development, `frontend/.env.local` still uses:

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001/api/v1` | backend base URL |

## Local Development Notes

Typical local usage:

```bash
npm install
npm run dev
```

If you want infrastructure from compose, start the pieces you need explicitly. The current compose file is closer to deployment wiring than to a minimal local dev stack.

## Database Behavior

Current backend database behavior uses `synchronize: false` with `migrationsRun: true`.

That means:

- Entity changes are NOT auto-applied at startup via synchronization.
- Migration scripts exist and are the active runtime schema management mechanism, running automatically during bootstrap (`migrationsRun: true`).
- The database schema is fully managed via TypeORM migrations.

## Current Caveats

- PostgreSQL host port is `5433`, not `5432`, when using compose
- compose expects an external MinIO-related network instead of defining MinIO itself
- object storage is external from the compose file’s perspective
- the frontend rewrites `/docs` and `/docs/:path*` to the docs-site service, so the app expects docs to be served under the `/docs` base path
