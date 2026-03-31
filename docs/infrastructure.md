# Infrastructure

This document covers the Docker Compose setup, Nginx configuration, and environment variables for Testsaurus.

---

## Docker Compose (`docker-compose.yml`)

```
Services:
├── postgres   — PostgreSQL 18 with pgvector extension
├── minio      — S3-compatible object storage (dev only)
└── (backend and frontend run locally via npm run dev)
```

### PostgreSQL

```yaml
image: pgvector/pgvector:pg17
ports: 5432:5432
environment:
  POSTGRES_DB: testsaurus
  POSTGRES_USER: testsaurus_dev
  POSTGRES_PASSWORD: testsaurus_dev
volumes:
  - postgres_data:/var/lib/postgresql/data
```

> The `pgvector/pgvector:pg17` image includes the `pgvector` extension pre-installed. TypeORM `synchronize: true` auto-creates all tables and indexes on first boot.

### MinIO (S3-Compatible Storage)

```yaml
image: minio/minio
ports:
  - 9000:9000   # S3 API endpoint
  - 9001:9001   # MinIO web console
command: server /data --console-address ":9001"
```

Artifacts (test run file uploads) and product knowledge files are stored here in development. The bucket is auto-created by `StorageService.onModuleInit()` on backend startup.

---

## Nginx Configuration

Production Nginx config is at `conf/nginx/testsaurus.qa.tech.nv`.

Key routing:
```nginx
# Frontend (Next.js)
location / {
    proxy_pass http://localhost:3000;
}

# Backend API
location /api/ {
    proxy_pass http://localhost:3001;
}

# File uploads (served from MinIO or S3)
location /uploads/ {
    proxy_pass http://localhost:9000/testsaurus/;
}
```

SSL termination, gzip compression, and WebSocket upgrade headers should be configured per environment.

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Required | Description |
|---|---|---|---|
| `PORT` | `3001` | No | HTTP server port |
| `FRONTEND_URL` | `http://localhost:3000` | No | CORS allowed origin |
| `DB_HOST` | `localhost` | Yes | PostgreSQL host |
| `DB_PORT` | `5432` | No | PostgreSQL port |
| `DB_USERNAME` | `testsaurus_dev` | Yes | DB username |
| `DB_PASSWORD` | `testsaurus_dev` | Yes | DB password |
| `DB_NAME` | `testsaurus` | Yes | Database name |
| `S3_ENDPOINT` | `http://localhost:9000` | Yes | S3/MinIO endpoint |
| `S3_ACCESS_KEY` | — | Yes | S3 access key |
| `S3_SECRET_KEY` | — | Yes | S3 secret key |
| `S3_BUCKET` | `testsaurus` | No | S3 bucket name |
| `S3_REGION` | `us-east-1` | No | S3 region |
| `GOOGLE_API_KEY` | — | No | Enables AI embedding + generation. Leave empty to disable. |
| `JIRA_BASE_URL` | — | No | Jira instance URL (system-wide default) |
| `JIRA_USER_EMAIL` | — | No | Jira user email (system-wide default) |
| `JIRA_API_TOKEN` | — | No | Jira API token (system-wide default) |
| `CONFLUENCE_BASE_URL` | _(falls back to JIRA_BASE_URL)_ | No | Confluence base URL if different |

### Frontend (`frontend/.env.local`)

| Variable | Default | Required | Description |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001/api/v1` | No | Backend base URL |

---

## Local Development

```bash
# Start infrastructure (PostgreSQL + MinIO)
docker compose up -d

# Start both frontend and backend with hot reload
npm run dev

# Start only backend
npm run dev:backend

# Start only frontend
npm run dev:frontend
```

Access:
- Frontend: http://localhost:3000
- Backend API: http://localhost:3001/api/v1
- MinIO Console: http://localhost:9001

---

## Database

Testsaurus uses **TypeORM `synchronize: true`** in development. This means:
- All entity changes are automatically applied to the database on startup.
- No migration files exist — the schema is derived entirely from entity decorators.

> **Warning**: `synchronize: true` must be set to `false` in production. In production, generate migrations with `typeorm migration:generate` and run them explicitly.

### PostgreSQL Permissions (if using a non-default user)

```sql
GRANT ALL ON SCHEMA public TO testsaurus_dev;
ALTER DATABASE testsaurus OWNER TO testsaurus_dev;
```

---

## Feature Flags

AI features are auto-disabled when `GOOGLE_API_KEY` is not set:

| Feature | Controlled by |
|---|---|
| Vector embeddings | `EmbeddingService.isEnabled` (requires `GOOGLE_API_KEY` + pgvector) |
| Semantic search | `SemanticSearchService.isEnabled` (same gate) |
| AI test generation | `AiGenerationService.isEnabled` (requires `GOOGLE_API_KEY`) |
| RAG knowledge chunks | Embedded with Gemini, only indexed when key is set |
