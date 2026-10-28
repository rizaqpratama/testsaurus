# Projects Module

**Path**: `backend/src/projects/`  
**Controller**: `ProjectsController`  
**Service**: `ProjectsService`  
**Entity**: `Project`

---

## Entity Schema

```ts
@Entity('projects')
class Project {
  id: number                // PK, auto-increment
  name: string              // unique
  slug: string              // unique, URL-safe identifier
  description: string       // nullable text
  color: string             // hex color, default '#6366f1'
  folders: Folder[]         // one-to-many
  testCases: TestCase[]     // one-to-many
  tags: Tag[]               // one-to-many
  createdAt: Date
  updatedAt: Date
}
```

---

## API Endpoints

| Method | Path | Guard | Description |
|---|---|---|---|
| `GET` | `/projects` | Auth | List projects visible to the current user |
| `GET` | `/projects/:id` | `READ_FOLDERS` scope | Get a single project |
| `GET` | `/projects/:id/stats` | `READ_TEST_CASES` scope | Aggregated dashboard statistics |
| `POST` | `/projects` | SuperAdmin | Create a new project |
| `PATCH` | `/projects/:id` | SuperAdmin | Update project (name, slug, color, description) |
| `DELETE` | `/projects/:id` | SuperAdmin | Delete project and all descendants |

---

## Service Logic

### `findAll(user: User): Project[]`
- **SuperAdmin**: returns all projects ordered by `createdAt ASC`.
- **Regular user**: queries via an inner-join on `project_members` — only returns projects the user is a member of.
- **Caching**: results are cached under `projects:user:{id}:v{gen}` for 5 minutes. The generation key (`projects:gen`) is bumped whenever a project is created, updated, or deleted.

### `create(dto): Project`
- Auto-generates a `slug` from the name if not provided using `slugify()` (lowercased, non-alphanumeric stripped, spaces replaced with `-`).
- Throws `ConflictException` if `name` or `slug` already exists.
- Bumps the projects cache generation after save.

### `update(id, dto): Project`
- Recalculates `slug` when `name` changes (unless a new `slug` is explicitly provided).
- Throws `ConflictException` if the new name collides.
- Bumps cache after save.

### `getStats(projectId): StatsResult`

Returns current project overview statistics on every request. These aggregates are not cached, so case edits, scheduled auto-to-stale changes, and run ingestion appear on the next page load. `calculatedAt` records when the read completed. The result contains:

| Key | Description |
|---|---|
| `testCases.total` | Total test case count |
| `testCases.byStatus` | Count by `draft`, `active`, `deprecated` |
| `testCases.byPriority` | Count by `low`, `medium`, `high`, `critical` |
| `testCases.recentlyAdded` | Last 5 test cases by `createdAt DESC` |
| `testRuns.total` | Total test run count |
| `testRuns.byStatus` | Counts across all run statuses, including failed, pending, partial, and timed out |
| `testRuns.recent` | Last 5 runs with pass/fail/skip/error counts |
| `testRuns.passRateTrend` | Latest 5 completed/failed executions with non-null completion time, displayed oldest to newest by completion time |
| `coverage.eligibleCount` | Active, non-embedded high/medium-priority cases with coverage auto/modified/stale/manual |
| `coverage.autoCount` | Eligible records currently marked auto |
| `coverage.coveragePercent` | Auto / eligible × 100; null when no eligible cases |
| `tags` | Top 8 tags by usage count |
| `folderBreakdown` | Root folders with their direct test case count |
| `teamWorkload` | Users with assigned items in in-progress runs |

Coverage uses the same source selector and summary function as daily coverage snapshots. Draft, deprecated, and embedded cases are excluded, as are low/critical priorities and skipped/other/null/unknown/legacy coverage. Modified, stale, and manual count only in the denominator; auto counts in both numerator and denominator. An excluded-only population has zero counts and a null percentage. Each source record, including a Scenario Outline, counts once. Overview coverage is live; dashboard coverage history reads immutable daily snapshots of coverage definition 2. Their values agree when captured from the same unchanged source population; later case edits can change the live overview. Old definition 1 snapshots are retained but excluded from current dashboard coverage. The separate overall `testCases.total` continues counting all project cases.

Pass rate is passed / (passed + failed + error) × 100, excluding skipped, other, and unexecuted outcomes. Outline parents with example children are rollups and are excluded to avoid counting results twice. The latest execution stays unavailable when it has no qualifying outcomes; the overview never substitutes an older percentage. The trend carries execution IDs and completion timestamps, so reruns of the same run remain distinct.

All aggregations are performed in a single `Promise.all` with 10 parallel queries.

---

## Caching Strategy

```
projects:gen            — epoch timestamp, bumped on any project mutation
projects:user:{id}:v{gen}  — per-user project list, valid for 5 min
```

The `v{gen}` suffix pattern means the old cached entry is simply abandoned (not evicted) when the generation bumps — the in-memory cache will eventually GC it.
