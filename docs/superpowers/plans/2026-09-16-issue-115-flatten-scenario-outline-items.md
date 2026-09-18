# Issue #115: Flatten Scenario Outline Into Parent and Row Items

## Goal

Replace the legacy `outlineExecutionStatuses` representation with one immutable source parent item and one resolved child item per Scenario Outline Examples row.

## Canonical execution identity

- `testCaseId` identifies source membership only.
- A regular executable item uses `tcRefId = REF`.
- An outline source parent is structural and uses `tcRefId = null`.
- An outline row child uses `tcRefId = REF#IDX`.
- `tcRefId` is unique within a test-run execution and is derived from immutable `snapshotRefId`, never from the current mutable test case.
- Pipeline resolution is always scoped by run ID, execution ID, and normalized `tcRefId`; it never falls back to `currentExecution` or selects the first shared `testCaseId`.

## Working branch

Implement only on `feat/115-flatten-scenario-outline-items`, created from `dev`. Existing stashes and unrelated Turbo logs remain untouched.

## Plan

1. Build one reusable Scenario Outline parser/expander using the existing Cucumber parser. Traverse every Examples block in source order, assign global positional indices unless a valid `_idx` overrides them, reject invalid/duplicate/out-of-range effective indices, and resolve placeholders in titles, steps, tables, and docstrings. Child raw Gherkin becomes a regular `Scenario` with no Examples block.
2. Extend `TestRunItem` with nullable `parentOutlineId` and `outlineIdx` plus self-relations. Remove runtime `outlineExecutionStatuses` types, DTO fields, and logic from backend/shared code.
3. Add a migration that adds structural columns and constraints, backfills collapsed outlines into parents and resolved children, then drops `outlineExecutionStatuses`. Enforce paired child fields, non-negative indices, no self-parent, per-execution child uniqueness, a composite same-run/same-execution self-FK, and cascading child deletion.
4. Centralize item construction so initial create, `startNewExecution`, pristine automated synchronization, snapshot synchronization, and `addItems` all produce identical normal or parent/child item shapes.
5. Derive parent status from children using the locked state machine. Child updates recalculate the parent; a parent status patch applies to all existing children; empty parents remain `not_executed`.
6. Keep membership boundaries narrow: manual outlines retain all rows, direct parent deletion is forbidden, deleting an outline membership removes the parent and cascades children, and automated row selection remains reserved for issue #116.
7. Rewrite execution summaries and run-state reconciliation to count only normal items and outline children. Outline parents, including empty retained parents, contribute zero.
8. Adapt legacy automated ingest so parents are never treated as result leaves. Exact resolved titles may address a child, while a legacy test-case-only outline result applies to all selected children until issue #117 adds row-addressed ingest.
9. Update reset/rerun, audit snapshots, Jira/artifact assumptions, reporting queries, and project backup/restore. Older backups containing legacy row statuses restore through compatibility expansion.
10. Make the minimum frontend/shared compatibility update needed to remove legacy row-status reads and writes and consume flattened backend items. Full hierarchical rendering and row selection remain issue #118.
11. Add utility, service, migration/database, backup/restore, ingest, summary, and frontend compatibility tests covering all acceptance criteria.

## Verification

Run backend and frontend tests, repository typechecking, backend/frontend builds, migration constraint tests against PostgreSQL, and `git diff --check`. Finish with a repository search confirming `outlineExecutionStatuses` remains only in intentional migration or old-backup compatibility code.
