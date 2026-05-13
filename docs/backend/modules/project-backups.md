# Project Backups Module

**Path**: `backend/src/project-backups/`  
**Controller**: `ProjectBackupsController`  
**Service**: `ProjectBackupsService`  
**Entity**: `ProjectBackup`

---

## Overview

Creates compressed ZIP backups of all project data (folders, test cases, test runs, tags, knowledge documents, AI chat sessions, audit logs, members) and supports full restore with validation. Backups are stored via the `StorageService` abstraction.

---

## Entity Schema

```ts
@Entity('project_backups')
class ProjectBackup {
  id: number
  projectId: number
  trigger: 'manual' | 'scheduled'
  status: 'pending' | 'completed' | 'failed'
  filename: string
  storageKey: string | null
  sizeBytes: number | null
  checksumSha256: string | null
  startedAt: Date
  completedAt: Date | null
  errorSummary: string | null
  createdAt: Date
  updatedAt: Date
}
```

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/backups` | `MANAGE_PROJECT_BACKUPS` | List backups ordered by createdAt DESC |
| `POST` | `/projects/:projectId/backups` | `MANAGE_PROJECT_BACKUPS` | Create manual backup |
| `DELETE` | `/projects/:projectId/backups/:backupId` | `MANAGE_PROJECT_BACKUPS` | Delete backup (removes storage object) |
| `GET` | `/projects/:projectId/backups/:backupId/download` | `MANAGE_PROJECT_BACKUPS` | Stream backup ZIP download |
| `POST` | `/projects/:projectId/restore/validate` | `MANAGE_PROJECT_BACKUPS` | Validate restore ZIP without applying |
| `POST` | `/projects/:projectId/restore` | `RESTORE_PROJECT_BACKUPS` | Execute full restore from ZIP |

---

## Service Logic

### `createBackup(projectId, trigger)`
1. Creates a `pending` record.
2. Collects all project entities into a `BackupBundle`.
3. Generates a ZIP with `manifest.json`, JSON data files, and binary file payloads.
4. Uploads ZIP to storage with key `project-backups/{projectId}/{uuid}.zip`.
5. Updates record to `completed` with size and SHA-256 checksum.
6. If `trigger === 'scheduled'`, runs retention cleanup.

### Backup bundle contents
- `manifest.json` — schema version, app version, source project info, section counts, file manifest with SHA-256s
- `data/*.json` — folders, tags, generation profiles, test cases, test runs, knowledge documents, AI chat sessions, feedback, audit logs, members
- `files/*` — knowledge document files and test-run artifacts

### `restore(projectId, buffer)`
1. Loads and validates ZIP bundle (schema version must match).
2. Validates that all referenced files exist in the ZIP.
3. Maps backup member emails to existing users; skips unmatched members/chat users.
4. Runs in a DB transaction:
   - Deletes existing project data (folders, test cases, test runs, tags, knowledge, members, etc.).
   - Re-inserts all entities with ID remapping for foreign keys.
   - Re-uploads artifact and knowledge files to storage.
5. Re-indexes knowledge documents and re-runs embedding for the project.

### Retention cleanup (`cleanupScheduledBackups`)
- Keeps most recent `BACKUP_RETENTION_COUNT` (default 10) scheduled backups.
- Also deletes backups older than `BACKUP_RETENTION_DAYS` (default 30).

---

## Configuration / Env Variables

| Variable | Default | Purpose |
|---|---|---|
| `BACKUP_RETENTION_COUNT` | 10 | Max scheduled backups to retain |
| `BACKUP_RETENTION_DAYS` | 30 | Max age of scheduled backups |
