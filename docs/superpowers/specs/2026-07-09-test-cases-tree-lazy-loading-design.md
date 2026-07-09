# Test Cases Tree — Lazy Loading — Design

**Date:** 2026-07-09
**Feature:** Fix the project Test Cases page so it scales past ~1000 test cases (currently hardcapped and slow)

## Problem

`frontend/src/app/projects/[projectId]/test-cases/page.tsx` loads the entire project's test
cases in one shot via `testCasesApi.listByProject(projectId, { limit: 1000 })`, then hands the
full array to `ProjectTree` to build an in-memory folder tree. With a 2,500-test-case project:

- Only the first 1,000 (by `updatedAt DESC`) ever load — the rest are silently missing from the UI.
- The backend query (`test-cases.service.ts#search`) does `leftJoinAndSelect` on `tags`
  (many-to-many) and `metadata` (one-to-many) while paginating with `.skip()/.take()`. Joining
  to-many relations multiplies rows before the SQL `LIMIT`/`OFFSET` applies, so even fetching
  "1000" test cases requires the DB to materialize and transfer a much larger row set.
- All loaded entities render into the DOM at once (drag-and-drop handlers, badges, etc. per row)
  with no virtualization.

Scope for this change is limited to the project Test Cases tree page (the page the bug was
reported against). Two other call sites share the same hardcoded-limit pattern
(`folders/[folderId]/page.tsx` at `limit: 500`, `test-runs/new/page.tsx` at `limit: 1000`) — they
are out of scope here and tracked as follow-up.

## Approach

Stop loading all test cases up front. Load the folder tree structure and lightweight per-folder
counts immediately; fetch a folder's test cases only when the user expands it. Search becomes a
server-side query instead of an in-memory filter, since collapsed folders won't have their test
cases loaded locally.

## Backend changes

### New endpoint: folder test-case counts

`GET /projects/:projectId/folders/test-case-counts` → `Record<number, number>` (folderId → count).

Implemented as a single `SELECT "folderId", COUNT(*) FROM test_case WHERE "projectId" = :projectId
GROUP BY "folderId"` — no joins, no full entity hydration. Not cached: the query is cheap even at
tens of thousands of rows, and avoiding a cache means no new invalidation coupling with
`test-cases.service.ts`'s existing `tc:gen` / folder-tree cache bumping.

Used to:
- show the per-folder test count on hover, correctly, even for folders never expanded
- compute the page header's total ("N test cases across M folders") without loading any test case rows
- drive the expand-chevron / "Empty folder" state before a folder has ever been loaded

No changes needed to `GET /folders/:folderId/test-cases` (already paginated, used for per-folder
lazy loads) or `GET /test-cases?projectId=&q=` (already paginated, used for server-side search).

## Frontend changes

### `test-cases/page.tsx`

- Drop the `testCasesApi.listByProject(projectId, { limit: 1000 })` call entirely.
- Fetch the folder tree (existing) and the new counts map in parallel.
- Page header total comes from summing the counts map, not `testCases.length`.
- `ProjectTree` no longer receives a `testCases` prop.

### `ProjectTree.tsx` data model

New state owned by `ProjectTree` (lifted above `FolderNode` so select-all and refresh can see
across folders):

- `loadedTests: Map<number, TestCase[]>` — folderId → loaded test cases. Absence means "not yet loaded."
- `loadingFolderIds: Set<number>` — folders currently fetching.
- `failedFolderIds: Set<number>` — folders whose last fetch failed.
- `counts: Map<number, number>` — passed down from the page, folderId → total test case count.

`loadFolder(folderId)` — calls `testCasesApi.listByFolder(folderId, { limit: 1000 })`, stores the
result in `loadedTests`, clears loading/failed flags. A per-folder cap of 1000 is acceptable here:
it's scoped to a single folder rather than the whole project, and is a pre-existing limit already
used by the folder-export action in this same file.

`FolderNode` calls `loadFolder(folder.id)` the first time it becomes expanded — including the
depth-0 folders, which auto-expand on mount (existing behavior) — via an effect gated on
`expanded && !loadedTests.has(folder.id) && !loadingFolderIds.has(folder.id)`. Re-expanding after
collapsing does not refetch.

Per-folder hover count and the "has children" / "Empty folder" logic switch from `tests.length`
to `counts.get(folder.id) ?? 0`, so they're correct pre-load.

Rendering:
- While loading: small inline spinner in place of the chevron/test rows for that folder.
- On failure: inline "Failed to load — Retry" row; clicking Retry re-triggers `loadFolder`.
- Otherwise: render `loadedTests.get(folder.id) ?? []` as today.

### Search

- `searchQuery` (existing state) drives a debounced (300ms) call to
  `testCasesApi.search({ projectId, q: searchQuery, limit: 100 })` whenever non-empty; `null`
  result state when the query is empty (meaning "not searching, use `loadedTests` as normal").
- While a search is active, the tree renders from the search results instead of `loadedTests`:
  - Only folders that are ancestors of at least one result are shown (replaces the current
    `folderHasVisibleContent`, which walks `tcMap`, with a version driven by the search response).
  - Matched test cases render directly from the search response for their `folderId`, regardless
    of whether that folder has been lazily loaded — this is what makes search correct against
    unexpanded folders.
  - If the response has exactly 100 results (the cap), show "Showing first 100 matches — refine
    your search" beneath the search box.

### Select-all

`handleSelectAll` is scoped to what's already loaded/visible — never triggers a full-project fetch:
- Search active → all current search results.
- A folder is drilled into (`selectedFolderId` set) → that folder's `loadedTests` entry (it must
  already be loaded to be viewing it).
- Otherwise → the union of every folder currently present in `loadedTests` (i.e., whatever has
  been expanded so far).

### Refresh after mutations

`onRefresh` (passed into `TestCaseRow`/`FolderNode` for delete/create/move/bulk actions) changes
from "reload everything" to a targeted invalidation:
1. Re-fetch the counts map.
2. Re-fetch every folder ID already present in `loadedTests` (i.e., whatever's currently expanded),
   replacing its entry.
3. For drag-and-drop moves specifically, also invalidate the source and destination folder IDs
   even if they weren't already in `loadedTests` (e.g., dropping into a collapsed folder) — this
   keeps counts/badges correct without eagerly loading their test list.

## Testing

- `ProjectTree.test.tsx`: rewrite fixtures to mock `listByFolder` per test and drive loading via
  `fireEvent` + `waitFor` instead of passing a synchronous `testCases` prop. Add cases for:
  first-expand triggers a fetch, second-expand does not (cache hit), a failed fetch shows
  Retry and Retry re-fetches, search mode surfaces a match in a folder that was never expanded,
  select-all only includes loaded folders.
- Backend: unit test for the new counts endpoint/service method (group-by correctness, empty
  project, folder with zero test cases absent from the map vs. present with 0).

## Self-Review

- Placeholder scan: none — all endpoints, caps, and behaviors are fully specified.
- Internal consistency: counts endpoint is intentionally uncached to avoid the cache-invalidation
  coupling described in Problem; this is called out explicitly rather than left implicit.
- Scope: limited to the project Test Cases tree page; the two sibling hardcoded-limit call sites
  are explicitly named as out of scope/follow-up, not silently ignored.
- Ambiguity: search-result cap (100), per-folder load cap (1000), and debounce (300ms) are all
  pinned to concrete values rather than left vague.
