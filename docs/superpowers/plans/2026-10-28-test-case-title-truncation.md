# Plan: Test case title truncation in dense lists

**Date:** 2026-10-28  
**Context:** Exploratory verification (Latch) confirmed long PNF-style titles ellipsize with Tailwind `truncate` in Review Anomaly, test run Results, and Manage assignments. Validation messages and other columns often wrap, so case titles look broken and unreadable.

## Goal

Make test case **reference + title** readable in execution and review surfaces without a repo-wide change to every `truncate` usage (sidebars, tabs, dashboards stay single-line).

## Non-goals

- Changing compact chrome (TabBar, Sidebar project names, Select values).
- Unlimited multi-line titles in virtualized pickers (cap at 2 lines + full string in `title` tooltip).

## Approach

1. **Shared display primitive** — `TestCaseRefTitle` with ref (mono, shrink-0) + title (`line-clamp-2`, `break-words`, `min-w-0 flex-1`), optional `title` attribute via `formatTestCaseRefTitle(ref, title)`.
2. **Review Anomaly** — Invalid Gherkin table + other review rows: adopt component; keep `align-top`; relax `table-fixed` width pressure where needed.
3. **Execution surfaces** — Test run result rows (including outline groups): adopt component, `items-start` on row flex; full title on link tooltip.
4. **Assignment virtual list** — Adopt component; increase per-row `estimateSize` for case/slot rows so two-line titles are not clipped.

## GitHub issue

- [#203](https://github.com/rizaqpratama/testsaurus/issues/203) — Readable multi-line test case titles in review and execution lists (covers component, Review Anomaly, test run Results, Manage assignments)

Implementation lands on branch `fix/gherkin-validation-issues-194-195` with commits referencing #203.

## Acceptance

- On Invalid Gherkin, sample long titles show at least two lines before ellipsis (or full wrap within clamp).
- Test run Results parent/child rows show more title text; hover exposes full ref + title.
- Manage assignments scenario list: titles use two-line clamp, no single-line ellipsis at ~500px for typical long names.
- Frontend tests pass; no virtual list row clipping (scroll position stable).

## Verification

- Manual: project 14 paths from Latch report (`work/latch/truncate-verify-20261028/report.json`).
- `npm run test:frontend -- TestCaseRefTitle` (and affected tests if any).
