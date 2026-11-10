# ARCH-05 / ARCH-06 migration progress

Issues: [#166](https://github.com/rizaqpratama/testsaurus/issues/166) Test Execution
and [#167](https://github.com/rizaqpratama/testsaurus/issues/167) Intelligence.
ARCH-05 is migrated first on `refactor/arch-05-test-execution`, branched from
`test/e2e-migration-journeys` (the E2E safety net) and merged with `origin/dev`.
Target: `release/refactor-hexagon-arch`. The commands use Yarn 4; the issue text
that mentions npm is stale.

## Approach

`TestRunsService` stays in place and operations leave it one at a time. Every
existing route keeps exactly one active handler, so the large service spec remains
a behavior check until its last method moves. Progress is measured by the
architecture exception inventories falling, not by files moved.

Before each transaction-sensitive PR, record in the PR the current isolation, lock
order, failure behavior and post-commit effects, then prove rollback by injecting a
participant failure.

## Baseline (after the `dev` merge and Jira split)

| Inventory | Total | ARCH-05 | ARCH-06 |
| --- | --- | --- | --- |
| Import exceptions (`exceptions.json`) | 217 | 45 | 12 (+3 shared ARCH-03/06) |
| Legacy HTTP operations (`legacy-operation-exceptions.json`) | 141 | 68 | 47 |

Baseline revision for startup comparisons: `d33874e` (the last code change in Phase 0;
later Phase 0 commits are documentation only). Compare each ARCH-05 PR's `HEAD`
against it.

Validation at the baseline: backend 1,205 tests passing (152 skipped without
fixtures), backend typecheck clean, architecture lint and cycle check pass with zero
documented cycles. The startup comparison of `b510bc6` (the `dev` merge) against
`d33874e` (the Jira split) passed: real startup, restart, auth, storage and database
checks, with exact route and OpenAPI parity.

## Phase 0 decisions

- `dev` was merged. Its `GET test-runs/:runId/review/invalid-gherkin` route reads
  catalog data through `CatalogReviewFacade.projectCaseIds` and
  `ExecutionCatalogFacade.runnableDefinitions`, not `test_cases` SQL. It stays on the
  legacy review controller under an ARCH-07 (D-01) exception.
- `JiraService` no longer imports Execution types. `JiraCommentRenderer`
  (`test-execution/adapters/issue-tracker`) renders run-item comments; golden
  snapshots were captured from the previous implementation before the move. Four
  helpers that nothing called were dropped. Execution and Intelligence both still use
  the shared `JiraService` transport until each gets its own adapter (A3 and ARCH-06).
- `test-run-reports/` is in ARCH-05 scope; the baseline already assigned its routes to it.
- `automation-health-check` already belongs to Test Management and is out of scope.

## Per-PR checklist

```bash
yarn architecture:check
yarn test:architecture
yarn workspace testsaurus-backend typecheck
yarn workspace testsaurus-backend vitest --config vitest.config.mts run <affected specs>
node backend/scripts/validate-arch01-startup.cjs <baseline-rev> HEAD <output-dir>
```

The startup comparison starts both revisions against disposable PostgreSQL and S3
and compares routes, OpenAPI, auth, schema and restart behavior. Run the relevant
`e2e/` journeys for the affected flow. Report skipped external-service tests.

## ARCH-05 status (Test Execution)

All 68 legacy HTTP operations owned by ARCH-05 are now vertical slices under
`backend/src/test-execution/features/`; the `test-runs/`, `archival/`,
`automation-reporting/` and `test-run-reports/` roots are retired and empty, and
`TestRunsModule`, `TestRunsService` and the other legacy controllers are deleted.
`AppModule` reaches Execution only through `TestExecutionModule`.

- **Slices:** 70+ use cases, each with its controller, input type and behavior tests.
  Controllers keep the original routes, scopes, guards, OpenAPI tags and operation ids.
- **Domain collaborators** (shared by several slices, in `domain/`): `TestRunReader`,
  `ManualExecutionState`, `ExecutionPlanning`, `ExecutionStarter`, `GithubBuilds`,
  `GithubDispatchPlanner`, `GithubDispatchSchedules`, `AutomatedIngest`,
  `GithubResultsIngestion`, `IngestResultParsers`, `TestRunRemoval`,
  `TestRunReportLifecycle`, `ProjectGoogleChatNotifications`, archival and reporting helpers.
- **Ports and adapters:** `IssueTracker` (Jira adapter) and `RunNotifier` (Google Chat adapter).
  The GitHub, scheduler, storage and audit-log transports are still imported directly
  under exact temporary exceptions (see below); they move behind ports with ARCH-07.
- **Public contracts:** `AutomationErrorRateFacade` replaces the dashboards' direct reader use.
- **Verification (every step):** backend typecheck, unit tests, architecture lint and
  boundary tests, and the real-boot startup comparison against `d33874e` (exact routes,
  OpenAPI, auth, storage, schema and restart behavior).

### Left for other workstreams
- D-02 project backups still read and restore Execution entities directly; the
  participant contract is part of the ARCH-07 coordinator work.
- The Execution-owned import exceptions that remain (scheduler, storage, audit log,
  Jira and GitHub transports, metadata relations) are listed in
  `backend/architecture/exceptions.json` with owner `ARCH-05` and a removal condition
  tied to the Platform contract that replaces each.
- The Playwright journeys in `e2e/` were not run for this branch.

## ARCH-06 status (Intelligence)

All 47 legacy HTTP operations owned by ARCH-06 are vertical slices under
`backend/src/intelligence/features/`. The `ai-chat/`, `ai-generation/`,
`product-knowledge/`, `embedding/`, `generation-profiles/`, `prompt-templates/` and
`llm-model-cards/` roots are retired and empty; `AppModule` reaches Intelligence only
through `IntelligenceModule`, and no ARCH-06 legacy operation exceptions remain.

- **Slices:** prompt versions (6), generation profiles (5), LLM model cards (11),
  product knowledge (9), embedding and semantic search (4), AI generation (2),
  AI chat (14, including the SSE `stream` and `resume` operations). Controllers keep the
  original routes, scopes, guards, throttling, OpenAPI tags and operation ids.
- **Domain collaborators:** `PromptBlocks`, `GenerationProfiles`, `LlmModelCards`,
  `ProductKnowledge`, `TestCaseGeneration`, `AiChat` (with the chat graphs, tools and
  prompt composer under `domain/chat/`), `EmbeddingService`, `SemanticSearchService`,
  the provider factory and model-list service under `domain/llm/`.
  Chat operations are thin use cases over `AiChat`; splitting its streaming core further
  is a follow-up, not a parity requirement.
- **Ports and adapters:** `TicketReader` (Jira adapter) replaces direct `JiraService`
  use in generation and chat; `EmbeddingProvider` (Gemini adapter).
- **Remaining exceptions (ARCH-06):** entity relations to Test Management and Identity
  entities, and `StorageService` in `AiChat` and `ProductKnowledge`
  (resolved by the ARCH-07 storage contract). The Jira adapter wraps the shared
  `JiraService` until the transport is split.
- **Verification (every step):** same gate as ARCH-05, including the real-boot comparison
  against `d33874e`.
- **Not done:** the Playwright journeys in `e2e/` have not been run against this branch.

## PR log

| Step | Scope | Status |
| --- | --- | --- |
| Phase 0 | `dev` merge, Jira rendering split, ownership map, baseline | done |
| A1 | Entities to `test-execution/domain`, remove `forwardRef` | done |
| A2 | Archival, automation reporting, notification settings, reports, dashboard reader | done |
| A3 | Issue-tracker and run-notifier ports with Jira and Google Chat adapters | done (CI and artifact transports remain direct, see above) |
| A4-A8 | Reads, manual flows, artifacts, ingestion, dispatch, rerun, stop, sync, schedules | done |
| A9 | Service, controllers and legacy modules deleted, roots retired | done (backup participant deferred to ARCH-07) |
| B1-B2 | Prompt templates, generation profiles, LLM model cards, product knowledge | done |
| C1-C3 | AI generation, AI chat, embedding and LLM provider code; roots retired | done |
