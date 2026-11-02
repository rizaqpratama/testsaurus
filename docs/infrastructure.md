# Infrastructure

This document describes the current repository infrastructure and deployment-oriented wiring.

## Docker Compose

Compose is split across two files, which are two independent compose projects:

| File | Project | Services |
|---|---|---|
| `docker-compose.data.yml` | `testsaurus-data` | `postgres` |
| `docker-compose.yml` | `testsaurus` | `backend`, `frontend`, `fumadocs` |

The split exists so the stateful and stateless halves have separate lifecycles —
`docker compose up -d --build` on the application never restarts or reinitialises
the database. MinIO is in neither file: it already runs separately and is reached
over the external `minio_minionetwork`.

Project names are pinned with the top-level `name:` key rather than inherited
from the checkout directory, because the project name is what determines volume
and network names.

### PostgreSQL

Current compose configuration:

- image: `pgvector/pgvector:0.8.2-pg18-trixie`
- container port: `5432`
- host port: `5433` (local override only; not published in the base file)
- database: `testsaurus`
- user: `testsaurus_dev`

Data lives in the volume `testsaurus_postgres_data`, declared `external: true`
and overridable with `POSTGRES_VOLUME`.

Two details worth not rediscovering the hard way:

- **`external: true` is a safety property, not a preference.** Compose never
  auto-creates an external volume. If the name is wrong, startup fails loudly
  instead of creating an empty volume and letting Postgres `initdb` a blank
  cluster — which presents as total data loss behind a perfectly healthy stack.
  The data is not actually gone in that scenario; the old volume is orphaned and
  still on disk.
- **The mount is `/var/lib/postgresql`, not `/var/lib/postgresql/data`.**
  PostgreSQL 18 places `PGDATA` at `/var/lib/postgresql/18/docker`, so the mount
  is the parent directory. "Correcting" it to `.../data` initialises a fresh
  empty cluster inside the same volume.

Only `docker compose down -v`, `docker volume prune` and
`docker system prune --volumes` delete data. A plain `down` never touches volumes.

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

Both projects use the same external network, `testsaurus_net`, as their
`default`. That shared network is what makes `postgres` resolvable from the
backend — Compose service-name DNS does not cross project boundaries. `backend`
additionally joins the external `minio_minionetwork` for S3.

Neither external network is created by compose:

```bash
docker network create testsaurus_net
docker network create minio_minionetwork   # if not already present
```

Startup fails until they exist.

The shared network's name comes from `SHARED_NETWORK`, defaulting to
`testsaurus_net`, so an environment can use its own (`testsaurus_dev_net`) without
editing the compose files. It must resolve to the same value for both stacks —
they are one network, and a mismatch puts the projects on separate networks where
`postgres` no longer resolves, with no error until the backend fails to connect.

## Running several environments on one host

`STACK_NAME` namespaces a whole deployment. The compose project names, the
shared network and the data volume all derive from it, so two checkouts on the
same Docker host stay disjoint — importantly, they cannot end up sharing a
database because the volume name moves with the stack.

| | `STACK_NAME` unset | `STACK_NAME=testsaurus_dev` |
|---|---|---|
| app project | `testsaurus` | `testsaurus_dev` |
| data project | `testsaurus-data` | `testsaurus_dev-data` |
| network | `testsaurus_net` | `testsaurus_dev_net` |
| data volume | `testsaurus_postgres_data` | `testsaurus_dev_postgres_data` |

A typical two-environment host keeps production in `testsaurus/` on `master`
with no `STACK_NAME`, and development in `testsaurus_dev/` on `dev` with
`STACK_NAME=testsaurus_dev`.

Do **not** use `COMPOSE_PROJECT_NAME` for this. It overrides the `name:` key in
both compose files identically, which collapses the app and data stacks into a
single project.

Two things `STACK_NAME` does not cover, because they are not derived from it:

- **Host ports.** `FRONTEND_PORT`, `BACKEND_PORT` and `DOCS_PORT` must differ
  between environments or the second stack cannot bind. So must the URLs built
  from them — `FRONTEND_URL`, `APP_BASE_URL`, `NEXT_PUBLIC_API_URL`.
- **MinIO.** Both stacks reach it over the shared external `minio_minionetwork`
  and resolve the same `minio`, so they share object storage unless given
  different `S3_BUCKET` values.

`testsaurus_net` is reused as `default` rather than added as a third network on
`backend` on purpose: Compose 2.19.1 intermittently drops one attachment when
recreating a container joined to three networks, which would leave the backend
running and healthy but unable to reach S3. Keeping both stacks on one shared
default also means a dropped secondary attachment does not break name resolution.

### Cross-project dependency ordering

`depends_on` cannot reference a service in another compose project, so the
application stack cannot wait for PostgreSQL to report healthy. Apply schema with
`make backend-migrate` before serving traffic; the backend no longer runs
migrations at boot and exits if the database is unreachable. `restart:
unless-stopped` closes the gap. Expect a few restarts when both stacks start
together, and start the data stack first to avoid them.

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
- Database: `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` (API/compose). Flyway (`make backend-migrate`) uses `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` — the same names dispatcher-workflows injects.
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

Current backend database behavior uses `synchronize: false` with `migrationsRun: false`.

That means:

- Entity changes are NOT auto-applied at startup via synchronization or TypeORM migrations.
- Schema is applied out-of-band with Flyway: `make backend-migrate` (or `npm run db:migrate`) against `backend/resources/sql`.
- Existing databases that already match V1 must be baselined with `make backend-baseline` so Flyway records version 1 without re-running CREATE.
- Apply migrations before starting the API (`make backend-migrate`, then `npm run dev`). The Flyway CLI must be on PATH.

## Current Caveats

- PostgreSQL host port is `5433`, not `5432`, when using compose
- compose expects an external MinIO-related network instead of defining MinIO itself
- object storage is external from the compose file’s perspective
- the frontend rewrites `/docs` and `/docs/:path*` to the docs-site service, so the app expects docs to be served under the `/docs` base path
