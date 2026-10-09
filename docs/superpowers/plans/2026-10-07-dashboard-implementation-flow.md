# Issue #109 — Dashboard Implementation Flow

Status: Parts 1–5 are implemented on the issue branch; Parts 6–7 remain planned. Implementation stops at each requested boundary.
Parts 1–2 implementation and verification: [dashboard module](../../backend/modules/dashboards.md).
Working branch: `issue/109-testsaurus-dashboard`.

References: [product plan](2026-10-07-customizable-project-dashboard.md), [architecture](../specs/2026-10-07-dashboard-architecture.md), [metric addition tasks](2026-10-07-key-metric-widget-additions.md).

## Working model

Implement one bounded part at a time. Each metric part is a complete vertical feature: data prerequisite → authorized API → registry/provider → widget views → drill-down → relevant validation. Do not implement all metric backends first and all UI afterward.

This sequence supersedes the product plan's earlier broad execution phases. Those phases remain coverage checklists; the metric/architecture documents remain the source of behavior and formulas.

For each part: review its remaining decisions, write a short concrete task/file plan, implement only when requested, complete appropriate checks, report what works and any limitations, and stop at that part's boundary. Do not start the next part automatically when the user requests only one part. Each part can be reviewed and committed independently; pushing, merging, deploying and releasing remain separate actions.

```mermaid
flowchart LR
  A[1 Dashboard skeleton] --> B[2 Error Rate]
  B --> C[3 Test Coverage]
  C --> D[4 Test Case Health States]
  D --> E[5 Failure Trends]
  E --> F[6 Test Execution Summary]
  F --> G[7 Integrated release checks]
```

This is the recommended working order, not a requirement to couple metric formulas. All metrics require the skeleton; Failure Trends reuses execution identity/history foundations established during Health, and Execution Summary reuses those established during Trends. Coverage's daily capture is independent of Error Rate's calculation. Future personal-dashboard sharing is outside these seven parts.

## Part 1 — Dashboard skeleton

Outcome: a working dashboard-management shell, without requiring any new metric data provider.

### 1A — Shared contracts and persistence

- Define dashboard/widget identities, metric/view config/version contracts, responsive layouts, canonical data result variants and server-computed capabilities.
- Add dashboard/widget/preference entities, reversible migrations, one project default, multiple private personal dashboards, user/project ownership constraints, revision conflicts and cascade rules.
- Implement create/copy/rename/delete/reset/selection and atomic widget collection saves. Future sharing uses the central access-policy extension; no dormant grants table or sharing UI.
- Add management scope, deliberate admin-role provisioning, shared-default audit and backup/restore compatibility. Include only the shared default in project backups.

### 1B — API and UI shell

- Implement dashboard CRUD/list/preference APIs, central dashboard access policy, metric authorization interface, derived catalog and bounded partial-result batch API.
- Build switcher, separate admin default edit mode, personal dashboards, edit drafts, Save/Cancel/Reset, responsive grid, widget shell/picker/config panel and accessible move/size actions.
- Establish view-registry contracts and draft isolation. Add individual generic renderers with the first metric that needs them, rather than implementing every chart before any real metric exists.
- An empty catalog/default is valid during this skeleton stage. Do not publish fake metrics to make the picker usable. Test structural widget editing with fixtures only; full add/remove/view switching with real catalog data is verified in Part 2.
- Keep the existing project overview accessible through a visible route/view until the new widgets replace its functions. Do not replace the current usable overview with an empty project landing page during the staged rollout.
- Start the new project default empty if no provider is enabled. Introduce system starter definitions as real metrics ship, without silently overwriting saved admin defaults or personal dashboards. Admins can add released metrics or explicitly restore the current starter layout.

Checks: migrations/ownership/scopes, CRUD/revisions/concurrent default creation, multiple-dashboard selection, shared versus personal edit rights, copy/delete fallback, default backup restore, keyboard/responsive behavior and draft conflict recovery.

Completion gate: users can manage/select dashboards and admins can maintain the project default; persistence and isolation work. No metric is falsely advertised as implemented. The old overview remains accessible.

## Part 2 — Error Rate widget

Use metric tasks **E1 → E2 → E3** from the metric addition plan.

- Add snapshot identity, latest-in-period/history readers and saved-contributor drill-down.
- Keep the existing daily calculation, selected runs, denominator, IQR filtering, lookback/cap, scheduler and retention unchanged.
- Register `automation_error_rate`; add number/line/bar/table views and compatible generic renderers as needed.
- Add period controls, latest-overall number display independent of the selected period, timestamp, null/gap/retention states and exact snapshot contributors.
- Exercise real add/hide/remove/copy/rename/view-switch/save/reload through the skeleton with this provider.

Checks: unchanged-calculation regression tests, saved-value consistency, period boundaries/null latest result, chart gaps, contributor reconciliation and permissions.

Completion gate: one complete real metric works end to end, including widget lifecycle and persisted view/config choices. No raw execution-period fallback.

## Part 3 — Test Coverage widget and daily source

Implementation status: completed on the issue branch. The production module, snapshot migration, scheduled capture, snapshot-only reader, widget views, and focused persistence/UI tests are in place. The new default widget appears when an administrator explicitly resets a project default or adds it from the catalog; existing saved defaults are preserved.

Use metric tasks **C1 → C2 → C3 → C4**.

- Confirm implementation details for daily time/timezone, retention, precision and retry behavior; formula and population are already agreed.
- Implement the project-summary function over existing `status`, `automationTestCoverage` and `isEmbedded` columns.
- Add daily snapshot table/entity/migration/job, idempotency, per-project failure handling, authorized history/latest readers and honest missing-history states.
- Register `test_coverage` with number/distribution/history views; latest-in-period number and persisted category breakdown.
- Add pie/donut renderers where required; reuse number/line/bar/table from Part 2.
- The separate automation-qualification function is not part of this slice. Capture the existing persisted categories; define any future qualification-job ordering when that function's rules are approved. Health does not update those categories.
- Do not promise historical contributor lists or dimensional filters unless this part stores sufficient dated evidence.

Checks: confirmed formula/category populations, empty population, outline record counting, scheduler/idempotency/failure states, snapshot history/period views, no live fallback and scope enforcement.

Completion gate: daily project coverage is captured independently of dashboard traffic, and all widget values/history come from its table. New installation has clearly labeled unavailable history until genuine captures exist.

## Part 4 — Test Case Health States widget

Implementation status: current active, non-embedded auto cases are expanded into executable scenarios; completed automated build outcomes are classified with configurable latest-N/recency rules. The widget includes bar/pie/donut/table summaries and a searchable, paginated state drill-down with exact build links. The reader uses a repeatable-read evaluation, current row-content matching for outlines, and separate counts for excluded outcomes. It distinguishes never-run, no-recent, only-excluded, and missing-identity Unknown reasons where retained history allows.

Use metric tasks **H1 → H2 → H3 → H4**.

- Resolve remaining population, scenario identity continuity, partial/terminal eligibility and configuration bounds before implementing those queries. Bands, denominator, configurable last-N default 10 and recency default 30 days are confirmed.
- Build reusable scenario execution-evidence/identity helpers and a separate pure classifier.
- Add authorized state summary and paginated search/detail reads over auto-case scenarios, including Unknown/never-run scenarios.
- Implement clickable state summary and compact evidence strips with sample sizes, excluded activity and exact build links. Keep original error outcomes distinguishable.
- No coverage-category writes, Error Rate calculation changes or new assumption that pass-rate “Flaky” requires alternation.

Checks: 90/50 boundaries, 30-day filtering before last-N, short samples, excluded/error outcomes, final retry deduplication, scenario absence, outline identity, summary/detail counts, accessible chips and exact-build navigation.

Completion gate: users can identify scenario states, inspect recent evidence and open the matching builds without reviewing each run individually. Shared query helpers are reusable without baking in Health's population/window.

## Part 5 — Failure Trends widgets

Implementation status: Part 5 adds daily Failure Trend and Recurring Failures widgets, period/sort/display settings, authorized paginated contributor reads, and current Health enrichment. The source is completed automated scenario outcomes in UTC `[from, to)` across all current coverage categories, grouped by canonical scenario reference and outline-content fingerprint. Missing canonical identities are excluded and counted separately.

Use metric tasks **F1 → F2 → F3**.

- Resolve remaining trend population and date/filter semantics. Reuse execution evidence/identity helpers from Part 4; use all qualifying results in the selected period, no last-N truncation.
- Implement daily period aggregates and recurrence rankings, ≥2 failed/error executions, sample sizes and stable pagination.
- Register `failure_trend_over_time` and `recurring_failure_ranking`; add line/bar/table views and period/bucket/scenario drill-down.
- Label Health enrichment as current, independently of the ranking period. Preserve missing-day null percentages.
- Never use Error Rate snapshots, reporting selections, IQR filtering or rolling population.

Checks: counts/rates and contributors reconcile, recurrence boundary, no last-N cap, final-outcome counting, rank pagination, historical-period/current-health distinction, permissions and gaps.

Completion gate: users can find worsening periods and recurring scenarios with complete selected-period evidence; Error Rate behavior stays separate.

## Part 6 — Test Execution Summary widget

Use metric tasks **S1 → S2**.

- Resolve remaining completion-time and incomplete-activity details; all-automated default/optional selected-run mode is confirmed.
- Implement distinct completed build counts, scenario outcome totals, execution table and filtered result reads using shared execution helpers.
- Register `test_execution_summary`, per-widget population selection and named count/distribution/table views.
- Add all-run versus selected-run picker, default 30-day period, stacked-bar option, outcome drill-down and exact build navigation.
- Keep unfinished activity outside finalized totals and avoid treating invalid/deleted selected runs as “all runs.”

Checks: project-wide/new-run inclusion, one/multiple run selection, independent widget config, repeated builds, all categories, zero-item builds, structural parent exclusion, incomplete separation and count/detail consistency.

Completion gate: multiple summary widgets can show independent project/run populations with accurate reconciled totals. Error Rate settings do not affect them.

## Part 7 — Integrated review and release checks

- Check ticket acceptance across the project default and catalog: Error Rate, Coverage, Health, Execution Summary and Failure Trends all available under viewer permissions.
- Maintain the starter layout/current default explicitly. Preserve older personal configs and admin edits; do not automatically replace them.
- Inventory the old overview functions and confirm each remains accessible or has a replacement before changing the default landing experience. Additional inventory/folder/tag/workload widgets are separate slices if needed; do not hide them inside a metric implementation.
- Run cross-feature authorization/identity/filter/navigation tests, realistic-history query profiling and release-gate E2E for shared default, multiple personal dashboards, reload/copy independence and metric drill-down.
- Complete required typechecks/builds/affected suites and configured lint where functional. Report baseline failures distinctly; do not defer each part's testing until this final review.
- Update user/backend/frontend docs, run `graphify update .` after application code changes, and report what is ready for release. Publishing/merging/deployment are not implied by the checks.

Completion gate: ticket requirements and staged-rollout compatibility are verified together. Future sharing and automation qualification remain their own follow-up plans, not unfinished requirements concealed in the dashboard feature.

## Starting a part

The user can request, for example, **“Implement Part 1: dashboard skeleton”** or **“Implement Part 2: Error Rate.”** The implementation report should state the completed part, checks/results, remaining blockers within that part, and the next suggested part. If a part is too large for one review, use its named substeps while retaining the same completion gate.
