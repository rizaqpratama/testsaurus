# Cucumber Import Module

**Path**: `backend/src/cucumber-import/`  
**Controller**: `CucumberImportController`  
**Service**: `CucumberImportService`  
**Entity**: `CucumberMigrationSkip`

---

## Overview

Temporary migration bridge for importing scenarios from Cucumber Studio via its JSON:API. Supports browsing folders/scenarios, importing selected scenarios into a Testsaurus folder, and skipping folders/scenarios with reason tracking.

---

## Entity Schema

```ts
@Entity('cucumber_migration_skips')
@Unique(['projectId', 'cucumberProjectId', 'entityType', 'entityId'])
class CucumberMigrationSkip {
  id: number
  projectId: number
  cucumberProjectId: string
  entityType: 'folder' | 'scenario'
  entityId: string
  reason: string | null
  actorId: number | null
  actorSub: string | null
  createdAt: Date
}
```

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/cucumber-import/projects/:cucumberProjectId/folders` | Auth (optional) | List Cucumber Studio folders |
| `GET` | `/cucumber-import/projects/:cucumberProjectId/scenarios` | Auth (optional) | List/search scenarios with migration state |
| `POST` | `/projects/:projectId/cucumber-import` | `WRITE_TEST_CASES` | Import selected scenarios into a folder |
| `POST` | `/projects/:projectId/cucumber-import/skips` | `WRITE_TEST_CASES` | Create a skip record |
| `DELETE` | `/projects/:projectId/cucumber-import/skips/:entityType/:entityId` | `WRITE_TEST_CASES` | Remove a skip record |

---

## Service Logic

### Scenario listing
- Fetches from Cucumber Studio JSON:API with `tags,folder` includes.
- Supports folder-scoped listing, search (client-side filter by name/folder/tags), and pagination.
- Results are annotated with migration state: `pending`, `imported`, or `skipped` (direct or inherited from parent folder).

### Migration state resolution
- `imported`: scenario has `TestCaseMetadata` with key `cucumberStudioId` matching a test case in the project.
- `skipped`: has a `CucumberMigrationSkip` record for the scenario or an ancestor folder.
- Otherwise: `pending`.

### Action word expansion
- Parses Cucumber Studio action word definitions (Ruby-like DSL with `call`, `step {action: ...}`, `step {result: ...}`).
- Recursively expands `call` statements up to depth 10 into Gherkin steps.
- Resolves template parameters (`"${param}"` and word boundaries) with call-site arguments.

### `importScenarios(projectId, body, actor)`
- Hydrates scenario tags from Cucumber Studio if not provided in body.
- Maps Cucumber `coverage` tag to `automationTestCoverage` field.
- Stores `cucumberStudioId`, `cucumberStudioProjectId`, and `cucumberStudioFolder` as test-case metadata.
- Creates test cases via `TestCasesService.create`.

---

## Configuration / Env Variables

| Variable | Purpose |
|---|---|
| `CUCUMBER_ACCESS_TOKEN` | Fallback Cucumber Studio API token |
| `CUCUMBER_CLIENT_ID` | Fallback Cucumber Studio client ID |
| `CUCUMBER_UID` | Fallback Cucumber Studio UID |

Users can also store personal credentials on their `User` record.
