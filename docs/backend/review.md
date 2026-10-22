# Review anomalies

Issues #181–#183 share `backend/src/review/` and types in `shared/src/review.ts`.

## Membership and coverage

- Automated runs use saved next-execution membership in `test_run_configured_test_cases`, including before dispatch. Execution history, jobs and outline examples never multiply source-case entries.
- Per-run manual Review uses distinct source cases in the run's **current** execution only.
- Coverage always comes from the current source case. No source-status restriction applies.
- The workspace stale queue includes `stale` cases configured in any automated run, measured or not. Manual-only and history-only membership do not qualify.
- Duplicate-measured-run detection requires more than one distinct configured automated run selected in `project_dashboard_automation_test_runs`. Coverage, branches and disjoint outline subsets do not exempt a case.

## API

All paths below are relative to `/api/v1/projects/:projectId`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/test-runs/:runId/review` | Current stale source cases for a run |
| POST | `/test-runs/:runId/review/promote` | Promote stale source cases still belonging to this run's Review |
| GET | `/review-anomaly/stale` | Workspace stale queue |
| GET | `/review-anomaly/multiple-measured-runs` | Duplicate measured membership |
| GET | `/review-anomaly/:queue/cases/:caseId/runs` | Full affected-run list |
| POST | `/review-anomaly/stale/promote` | Explicit source coverage promotion |

Read routes require **both** `READ_TEST_CASES` and `READ_TEST_RUNS`. Promotion additionally requires `WRITE_TEST_CASES`. The existing guard checks project membership and API-key project boundaries. Every query also enforces project identity on cases, runs and measurement selections; per-run and full-run-list endpoints reject mismatched URL resources.

Read queries accept `page` (1-based), `limit` (default/max **100**) and case-list `q` (literal title/reference substring, max 200 characters). Totals count source cases, not outline rows. Ordering is case title then ID, or run name then ID. Reads use a repeatable-read snapshot for consistent totals, page rows and context. Responses follow the normal `{ data, meta }` convention. Workspace rows preview three runs; the run-list endpoint paginates every affected run. Branch and selected zero-based outline-row indexes come from current automation configuration.

Case lists also accept the existing test-case filters: repeated `status`, `priority`, `automationTestCoverage`, and `tags`, plus JSON-encoded `metadata` (`[{"key":"area","value":"checkout"}]`). Empty groups do not narrow; values within a basic group match any, tags match any case-insensitive exact name, and metadata pairs must all match (exact key, case-insensitive value substring). Filters intersect anomaly eligibility before counting/pagination; they never expand membership or multiply source rows. No status/priority/coverage filter is applied by default. Selecting non-stale coverage on a stale queue therefore yields no matches, while duplicate-measured membership remains coverage-independent unless explicitly filtered.

Promotion accepts `{ "ids": [1, 2] }`, with 1–100 submitted IDs, deduplicated server-side. Each case has its own transaction and returns `success`, `skipped` with an eligibility reason, or `failed` with retry guidance. Source rows are locked before checking current coverage; qualifying membership and run rows are held with shared locks through commit. Concurrent removal cannot invalidate a checked membership before the write, and concurrent/repeated promotions cannot create duplicate transitions. Coverage and actor-attributed `stale → auto` audit diffs commit atomically. Failures roll back only the affected case. Normal case-cache generation and audit-actor cache invalidation follow successful writes. No execution or daily snapshot data is modified.

Run-scoped promotion rejects a missing/wrong-project run, then revalidates each stale source against that specific run: saved configured membership for automated runs, current-execution membership for manual runs. It locks the run before choosing membership so execution-mode/current-execution changes cannot race a successful write. Cases removed from the run, historical/manual-only entries outside its current execution, and changed coverage are skipped even if another run still contains that case. The workspace endpoint retains its original automated-membership requirement; manual-only cases can be promoted only through their current run Review.

## Frontend

- Run Review: `/projects/:projectId/test-runs/:runId/review`.
- Workspace sidebar: **Workspace → Review Anomaly**.
- Workspace tabs: `/review-anomaly/stale` and `/review-anomaly/multiple-measured-runs`.
- Case pages use a fixed 100 rows, with only the visible range (for example, `1–100 of 252 cases`) and Previous/Next controls. Selection is explicitly page-scoped and clears on page/search/filter changes. Row and bulk promotion are available to case writers in the workspace stale queue and automated/manual run Review; readers and the duplicate tab remain read-only. Promotion refreshes eligibility/counts and the open Split View, retains URL/filter state, and keeps unresolved outcomes for run-scoped retry. It changes source coverage only, never execution results/history. The backend retains its bounded `limit` parameter for API consumers; frontend shared links ignore legacy page-size values.
- Review reuses the explorer's `TestCaseFilterCard` presentation (surface, border, header and spacing) and `TestCaseFilterPanel` (search, basic/advanced filters and Search/Clear actions). Editing a draft does not fetch; Search or Enter applies it and resets to page 1, while Clear restores the unfiltered anomaly list. Searching an unchanged filter refreshes the list; no extra Refresh button is added. The explorer's whole-project fetching hook is not used.
- Search (`q`), structured filters and page are URL-backed, so refresh, shared links and browser back/forward restore the same review query. Default values and legacy `limit` parameters are omitted from generated URLs. Out-of-range pages are replaced with the last available page after refreshed eligibility changes; unrelated parameters such as `executionId` are preserved, but review filters do not spill into Results links.
- Compact desktop tables show source cases, coverage and affected-run counts. Expanding a count reveals run/branch/outline/configuration links; a bounded preview still offers a paginated full run list. Manual empty states refer to current execution membership, not saved automated configuration.
- Normal case-link activation opens the existing resizable Split View without changing the review URL, page, selection or expanded run details. This applies to both workspace queues and automated/manual run Review. Modified clicks keep ordinary full-detail links; the panel's explicit **Go** action still opens full details. Closing restores focus to the originating link, or the queue's search field if that row has disappeared. Existing Split View detail actions remain available; this is not a new strict read-only mode.
- Split View handles unavailable cases, retryable failures and out-of-order requests. Review-originated previews validate the returned case's project, and promotion attempts trigger a targeted refresh of the currently open case so source coverage does not remain stale in the preview. No new backend API is required.

## Validation

```bash
npm run test --workspace=backend -- src/review src/common/guards/project-scope.guard.spec.ts
npm run test --workspace=frontend -- src/components/review src/components/test-runs/TestRunPageTabs.test.tsx src/components/test-runs/TestRunDetail.test.tsx

# Point only at an isolated PostgreSQL instance. Tests create and remove their
# own uniquely named schema; they never modify application tables.
REVIEW_TEST_POSTGRES=postgresql://postgres@127.0.0.1:35441/postgres npm run test --workspace=backend -- src/review/review.persistence.spec.ts
```

PostgreSQL tests cover 501-case pagination, manual/current versus historical membership, outline deduplication, branch/subset-independent measured detection, project isolation, complete run discovery, explicit promotion, repeated/concurrent requests, membership-removal races and transactional audit failure/partial retry.
