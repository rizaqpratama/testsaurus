# Test Cases Module

**Path**: `backend/src/test-cases/`  
**Controller**: `TestCasesController`  
**Service**: `TestCasesService`  
**Entities**: `TestCase`, `TestCaseMetadata`

---

## Entity Schema

```ts
@Entity('test_cases')
class TestCase {
  id: number
  refId: string           // unique, auto-set to "TC-{id}" after first save
  title: string
  content: string         // full Gherkin text (steps only, no Feature/Scenario headers)
  folderId: number | null // nullable for embedded scenarios
  folder: Folder | null
  projectId: number
  project: Project
  status: 'draft' | 'active' | 'deprecated'   // default: draft
  priority: 'low' | 'medium' | 'high' | 'critical'  // default: medium
  isEmbedded: boolean     // true = Embedded Scenario, excluded from similarity checks
  metadata: TestCaseMetadata[]
  tags: Tag[]             // many-to-many via test_case_tags join table
  createdAt: Date
  updatedAt: Date
}

@Entity('test_case_metadata')
class TestCaseMetadata {
  id: number
  testCaseId: number
  key: string
  value: string
}
```

Extra columns managed by raw SQL (EmbeddingService):
- `fingerprint TEXT` — SHA-256 hash of normalized When+Then steps (for exact duplicate detection)
- `action_hashes TEXT[]` — array of hashes per When/Then step (for Jaccard similarity)
- `search_vector TSVECTOR` — weighted full-text index: title (A), when/then (B), given (C), tags (D)

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/test-cases` | Auth | Global search with filters |
| `GET` | `/projects/:projectId/test-cases` | `READ_TEST_CASES` | All TCs in project |
| `GET` | `/folders/:folderId/test-cases` | `READ_TEST_CASES` | TCs in a folder |
| `GET` | `/test-cases/:id` | `READ_TEST_CASES` | Single TC with folder, tags, metadata |
| `POST` | `/folders/:folderId/test-cases` | `WRITE_TEST_CASES` | Create a test case |
| `POST` | `/test-cases/:id/duplicate` | `WRITE_TEST_CASES` | Copy a test case under a new title |
| `PUT` | `/folders/:folderId/test-cases/order` | `WRITE_TEST_CASES` | Rewrite the folder's manual order (complete id list) |
| `PATCH` | `/test-cases/:id` | `WRITE_TEST_CASES` | Update test case |
| `DELETE` | `/test-cases/:id?confirm=` | `DELETE_TEST_CASES` | Move a test case to Trash (`confirm` = its refId when a test run uses it) |
| `GET` | `/test-cases/:id/metadata` | `READ_TEST_CASES` | Get metadata key-values |
| `PUT` | `/test-cases/:id/metadata` | `WRITE_TEST_CASES` | Replace all metadata |
| `DELETE` | `/test-cases/:id/metadata/:key` | `WRITE_TEST_CASES` | Delete a single metadata key |
| `POST` | `/test-cases/:testCaseId/tags/:tagId` | `WRITE_TEST_CASES` | Add a tag |
| `DELETE` | `/test-cases/:testCaseId/tags/:tagId` | `WRITE_TEST_CASES` | Remove a tag |
| `GET` | `/test-cases/:id/similar` | `READ_TEST_CASES` | Find semantically similar TCs |
| `POST` | `/projects/:projectId/test-cases/search-semantic` | `READ_TEST_CASES` | Semantic search by text query |
| `POST` | `/projects/:projectId/test-cases/sync-ref-ids` | `WRITE_TEST_CASES` | Synchronize existing references to the saved prefix; report skipped conflicts |
| `POST` | `/projects/:projectId/test-cases/reembed` | SuperAdmin | Reembed all TCs in a project |
| `GET` | `/projects/:projectId/steps` | `READ_TEST_CASES` | Unique Gherkin steps for autocomplete |

### Trash Endpoints

All use `DELETE_TEST_CASES`: delete, restore and permanent delete share one permission.

| Method | Path | Description |
|---|---|---|
| `POST` | `/projects/:projectId/test-cases/delete-impact` | Body `{ ids?, folderIds? }`. Which selected cases are used by test runs (or called by other cases, for embedded scenarios) and what the user must type to confirm |
| `POST` | `/projects/:projectId/test-cases/trash` | Body `{ ids?, folderIds?, confirm? }`. Moves cases (and the cases of whole folder subtrees, which are then removed) to Trash; returns `{ trashBatchId, count }` |
| `GET` | `/projects/:projectId/test-cases/trash` | Paginated, searchable Trash listing with days remaining |
| `POST` | `/projects/:projectId/test-cases/trash/restore` | Body `{ ids }` or `{ batchId }` (Undo). Returns the restored cases and the future-scope removals awaiting review |
| `POST` | `/projects/:projectId/test-cases/trash/pending-scope` | Unreviewed scope removals for cases |
| `POST` | `/projects/:projectId/test-cases/trash/resolve-scope` | Body `{ removalIds, apply }`. Re-add (or dismiss) reviewed removals; returns `{ applied, skipped: [{ id, reason }] }` |
| `POST` | `/projects/:projectId/test-cases/trash/purge` | Permanently delete cases that are in Trash |
| `GET` | `/projects/:projectId/folders/:id/delete-impact` | Same impact check for deleting a folder |

### Embedded Scenario Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/projects/:projectId/embedded-scenarios` | List embedded scenarios |
| `POST` | `/projects/:projectId/embedded-scenarios` | Create an embedded scenario |

---

## Service Logic

### `syncRefIds(projectId)`

Uses the saved project prefix (or `TC`) and preserves numeric suffixes, falling back to the case id when no numeric suffix exists. Locks the project for the transaction. Reserves already-synchronized references before planning updates, then considers remaining cases by ascending id so the same duplicate claimant wins regardless of retrieval order. Existing owners are preserved. In-project duplicates and references owned by another project are skipped and returned in `conflicts`; other cases update together. The response includes `projectId`, `refIdPrefix`, `total`, `updated`, `alreadySynced`, and `conflicts` (`id`, `refId`, `target`, `reason`). Updated references invalidate the test-case cache and receive audit entries.

General Settings confirms prefix changes when the user clicks Save General Settings. The dialog previews the old/new prefix and explains that the change applies only to Testsaurus test cases: reference IDs in automation code must be updated manually. Cancel makes no API calls. Proceed first saves settings, then synchronizes the project's references. Changes to other settings with an unchanged prefix save normally. Prefix changes require test-case write permission. An inline report in the General card distinguishes full success, partial success with skipped-case links, and failure after the prefix was saved. Sync failures can be retried without re-saving the project. There is no separate synchronization section.

Issue #176 regression tests cover both input orders for an old-prefix claimant and an existing owner, deterministic duplicate claimants, normal updates, external conflicts, and the settings interaction. These reproduce the confirmed planning defect; the cause of the reported production 500 still requires the production stack trace.

### `search(query, currentUser): PaginatedResult`

Supports filtering by: `q` (text: title, content, refId, folder name), `projectId`, `folderId`, `status`, `priority`, `tags[]`, `isEmbedded`, `page`, `limit`.

Ordering: `sortBy` (`sequence` | `title` | `status` | `priority` | `coverage`) + `sortDir` (`asc` | `desc`). `sequence` is the per-folder manual (drag-and-drop) order; the enum fields sort by domain order (priority low→critical), not alphabetically. An explicit `sortBy` always wins, relevance included. Without one, the legacy default applies — relevance with `q`, `updatedAt DESC` without — so callers that never send a sort are unaffected. Sort params are part of the list cache key.

### `reorderFolderTestCases(folderId, orderedIds): { reordered }`

Rewrites `sequence` (1-based) for a folder from a complete, explicitly ordered id list. Rejects foreign ids, duplicates, and partial lists. Takes the project's pessimistic-write lock (the same one `create` takes via `claimNextRef`), so reorders cannot interleave with a concurrent create's append-to-end. Bumps the test-case generation and writes one folder-level audit entry. New test cases append at `MAX(sequence)+1` within their folder; moving or duplicating a case into another folder appends it at that folder's end.

- Project-scoped queries are cached.
- Cross-project global search is scoped to the user's member projects (SuperAdmin sees all).

### `create(folderId, dto): TestCase`

1. Verifies folder exists.
2. Resolves tags if `tagIds` provided.
3. Saves TC with `status: 'draft'`.
4. Sets `refId = "TC-{id}"` in a second save.
5. Saves metadata entries.
6. Bumps TC generation cache and invalidates steps cache.
7. Fire-and-forgets `EmbeddingService.scheduleEmbed(id)`.
8. Fire-and-forgets `SemanticSearchService.checkDuplicate()` — logs a warning if fingerprint matches an existing TC.

### `createEmbedded(projectId, dto): TestCase`

Same as `create` but `folderId = null` and `isEmbedded = true`. No duplicate check.

### `duplicate(id, dto): TestCase`

Copies everything except identity (`id`, `refId`) from the source under `dto.title`; the create path claims a fresh `refId`.

- `dto.folderId` is optional. Absent, the copy lands in the source's own folder.
- A supplied folder must exist (`NotFoundException`) and belong to the same project as the source (`BadRequestException`) — `refId` numbers are claimed per project, so a copy must not cross one.
- Embedded scenarios cannot be duplicated (`BadRequestException`).

The frontend uses `folderId` for bulk duplication: the destination is picked once and every selected case is copied into it, flat.

### `update(id, dto): TestCase`

- If `folderId` changes, resolves the new folder and updates `projectId`.
- If `tagIds` changes, replaces the tag set.
- If `metadata` changes, deletes all existing metadata and re-inserts.
- Re-embeds if `title` or `content` changes.
- Computes diff and logs to audit log if anything changed.

### `getProjectSteps(projectId): string[]`

Extracts all unique Gherkin step lines (matching `Given|When|Then|And|But`) from all TCs in the project. Used by the frontend editor for autocomplete. Cached for 15 minutes under `steps:{projectId}`.

### `findSimilar(id, limit): SimilarTestCase[]`

Delegates to `SemanticSearchService.findSimilar()` — uses hybrid vector+BM25+Jaccard scoring with MMR reranking. Returns empty array if embedding is disabled or unavailable.

---

## Trash and deletion

Deleting never removes the row: `TestCaseTrashService` sets `deletedAt` (a TypeORM `@DeleteDateColumn`, so `find`/QueryBuilder hide trashed cases automatically). Hand-written SQL that reads `test_cases` filters `"deletedAt" IS NULL` itself — new raw queries must do the same. The `refId` stays reserved while a case is in Trash.

**Retention.** Cases stay recoverable for `TEST_CASE_TRASH_RETENTION_DAYS` (30). The `test-case-trash-purge` schedule (created at startup, daily 01:30 Asia/Jakarta) permanently deletes older ones.

**Confirmation.** A plain delete needs no typing. If any selected case appears in a test run (any status, including completed builds), or is an embedded scenario that other cases call via `call("title")`, `confirm` is required: the case's refId for a single case, otherwise the number of such cases. The check runs in the delete transaction, so a stale client fails with `409 DELETE_CONFIRMATION_REQUIRED` and the fresh impact.

**Test runs keep their history.** `test_run_items.testCaseId` is `ON DELETE SET NULL`. Trashing stamps `sourceDeletedAt` on the items; a permanent purge leaves them with `testCaseId = NULL`. Items keep their snapshot, results, notes, assignees, artifacts, Jira links and attribution, and the UI shows a "Source deleted" state. Old builds are never rebuilt from surviving live cases.

**Future scope.** Trashing removes the cases from each run's configured cases, outline selections and job assignments, bumps the configuration version (so a concurrent editor conflicts), and records each removal in `test_case_trash_removals`. Restoring a case **never** re-adds it; re-adding runs the same rules as saving run settings (live, non-embedded case of the run's suite; job assignments need the case in the next build; outline rows must still exist) and reports anything that no longer fits instead of applying it; the run settings page lists the removals so the user can add them back or dismiss them. At dispatch, a job with no assignments is skipped (never treated as "run everything"), dispatch fails if no job is left, and a build whose captured cases were deleted mid-flight fails with `TEST_CASES_UNAVAILABLE` instead of running a smaller suite.

**Folders.** Deleting a folder trashes the cases in its subtree (recording the folder path); `test_cases.folderId` is `ON DELETE SET NULL` so they survive. On restore a case returns to its folder if it still exists, otherwise the path is recreated, otherwise it goes to the project root.

**Embedded scenarios in run screens.** Run screens expand `call("...")` steps from `GET /projects/:projectId/embedded-scenarios/step-source`, which includes scenarios in Trash (a live scenario with the same title wins). Once an embedded scenario is permanently deleted, builds that called it show the `call` line without its sub-steps.

**Limits.** Cases hard-deleted before this feature are not in Trash; recover them from a project backup. Project backups do not include trashed cases, and restoring a backup keeps run items whose source case is not in the backup as "source deleted" items.

---

## Caching

```
tc:gen:{projectId}                  — generation key, bumped on create/update/delete
tc:list:{projectId}:v{gen}:…        — paginated list results, 5 min TTL
steps:{projectId}                   — unique step autocomplete list, 15 min TTL
similar:{testCaseId}                — cleared when TC is re-embedded
```
