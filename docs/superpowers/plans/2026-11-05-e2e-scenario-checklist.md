# E2E journey and scenario checklist

Companion to the [migration coverage plan](2026-11-05-migration-e2e-coverage.md).
Local execution only; CI is deferred. Automated writes use the disposable stack
on port 3300. Latch on the signed-in port-3000 app is for selector exploration.

## How to use this checklist

- A journey owns a coherent lifecycle and its assertions. Prefer expanding that
  journey over adding another test that repeats its setup and happy path.
- Keep named `test.step` checkpoints for creation, editing, reload, execution,
  and deletion. Assert outcomes at each step, not only at the end.
- Keep distinct authorization roles and rejected-write cases independent. A
  failure halfway through a successful lifecycle must not hide those checks.
- Each journey owns its data, can run alone, and cleans up after failure. Tests
  never depend on another test's output or test order.
- `Planned`: no equivalent automated assertions. `Implemented`: code exists but
  the current revision has not passed. `Passing`: verified locally with a dated
  result. `Blocked`: name the missing fixture/environment and retain the gap.
  `Deferred`: intentionally postponed by the user.
- A group of route/security tests can map to one row below. Test count is not a
  count of product journeys, and a passing route check is not report correctness.
- When extending a journey, mark new assertions planned until they pass. When
  replacing tests, move all unique assertions and role requirements first, remove
  the superseded test, then run the full local suite and update this checklist.

## Implemented inventory

Validated November 6, 2026: **47/47 executable tests passed, no skips, 2.5 minutes**
including isolated stack setup/teardown with cached images and the serial builder.
E2E typecheck also passed. J09 adds one complete report lifecycle and replaces five
unseeded route-load checks. J14–J20 and J22–J24 now exercise their planned UI
lifecycles; J26–J31 add review, archival, model-card and priority QA extensions.

Paths are relative to `e2e/tests/`. J01–J10 IDs are also in the test titles.

| ID | Priority | Journey / role and prerequisites | Scenarios and expected outcomes | Test mapping | Status |
| --- | --- | --- | --- | --- | --- |
| J01 | P0 | Project → catalog → manual execution → deletion; admin creates project, regular Member owns subsequent work | UI project/folder/case creation; edit Gherkin/tags/metadata; reload/search/filter; UI manual-run creation with explicit saved-case selection; step evidence and passed verdict persist; run completes; cancel deletion preserves case; confirm deletion through UI, reload empty folder and deny stale resource read | [smoke.spec.ts](../../../e2e/tests/smoke.spec.ts), 1 test, 8 named steps | Passing |
| J02 | P0 | Read-only Tester in a seeded project | Browser and HTTP can read case; create/edit/delete return 403; stored content and folder membership remain unchanged | [catalog-access.spec.ts](../../../e2e/tests/catalog-access.spec.ts), reader test | Passing |
| J03 | P0 | Anonymous request, then signed-in outsider; seeded private project | Anonymous case read returns 401; outsider case/list reads and edits/deletion return 403; Member can still read unchanged case | catalog-access.spec.ts, anonymous/outsider test | Passing |
| J04 | P0 | Member of A; no membership in B; one case/folder in each | A read succeeds; direct B case read/edit and B folder create return 403; admin confirms B data and folder contents unchanged | catalog-access.spec.ts, cross-project test | Passing |
| J05 | P0 | API-key lifecycle; issuer has access to both A and B, key limited to A and read scope | Issue key; A read succeeds; write and B read return 403; data unchanged; revoke key; same key returns 401 while issuer bearer still works | catalog-access.spec.ts, key lifecycle test, 2 named steps | Passing |
| J06 | P0 | Member with previously issued key; admin can remove membership | Key works before removal; after removal both Member bearer and key return 403; admin retains access | catalog-access.spec.ts, membership-removal test | Passing |
| J07 | P0 | Member; seeded original case | Invalid update returns 400 without altering title/content/metadata; empty-title creation returns 400 without adding a case | [catalog-persistence.spec.ts](../../../e2e/tests/catalog-persistence.spec.ts), 1 test | Passing |
| J08 | P0 | Tester with execute scope; Member seeds four-case manual run | Passed step evidence leaves verdict Not Executed and run not started; explicit passed/failed/skipped verdicts persist; fourth case remains untouched; UI counts and execution summary agree (4 total, 3 executed); run stays in progress; later edits preserve executed and untouched titles, steps and evidence in API and reloaded UI | [manual-execution.spec.ts](../../../e2e/tests/manual-execution.spec.ts), 1 test, 4 named steps | Passing |
| J09 | P0 | Member/API-key ingest actor, Tester viewer and outsider; versioned local report archives and synthetic execution | Ingest known passed/failed outcomes; verify overview, suite/behavior/package trees and scenario deep links after reload; download exact report/execution attachment and frontend-proxy bytes; replay preserves identities and one ingest; second all-passed build leaves old failure/report/file intact; outsider denied API and proxy reads | [report-lifecycle.spec.ts](../../../e2e/tests/report-lifecycle.spec.ts), 1 test, 6 named steps | Passing |
| J10 | P0 | Anonymous report API requests | Overview and suite/behavior/package APIs reject unauthenticated requests independently of the positive journey; fixed IDs exercise guard refusal before lookup | [native-reports-gate.spec.ts](../../../e2e/tests/native-reports-gate.spec.ts), 1 test | Passing |
| J11 | P0 | Anonymous artifact requests to backend and frontend proxy | Artifact and backup-shaped storage keys refused; frontend proxy returns 401 without login redirect. No successful file read is tested here | [artifact-auth.spec.ts](../../../e2e/tests/artifact-auth.spec.ts), 3 tests | Passing |
| J12 | P0 | Production frontend/API responses | Required security headers exist on both origins; frontend CSP permits the API origin | [security-headers.spec.ts](../../../e2e/tests/security-headers.spec.ts), 3 tests | Passing |
| J13 | P0 | Production frontend bundles and scanner paths | Four map paths return 403/404; a real page loads bundles and their bodies contain no sourceMappingURL | [source-maps.spec.ts](../../../e2e/tests/source-maps.spec.ts), 5 tests | Passing |
| J14 | P1 | Admin-managed membership and roles; a newly synced user transitions from Tester to Member and is removed | Project listing, direct read, denied writes, granted write, and post-removal denial reflect each role after API reload; admin retains access | [membership-roles.spec.ts](../../../e2e/tests/membership-roles.spec.ts), 1 test, 3 named steps | Passing (Nov 5, 2026) |
| J16 | P1 | Member imports a versioned local Gherkin fixture with nested folders and a Scenario Outline | Folder hierarchy, content/metadata and coverage persist; repeat import skips duplicates; selected run expands two outline rows; invalid destination leaves catalog unchanged | [cucumber-import.spec.ts](../../../e2e/tests/cucumber-import.spec.ts), 2 tests, 4 named steps | Passing (Nov 5, 2026) |

### J01 coverage boundaries

Project/folder/case/run creation, case editing, search, step statuses, verdict, and
case deletion with cancel/confirm use the UI. Membership/tag prerequisites, suite
lookup, filtered API checks, persistence verification, and project cleanup use the
API. This journey proves regular Member writes as well as admin project creation;
consolidation must retain that distinction.

J08 owns mixed outcomes and frozen snapshots, avoiding a second copy of J01's
successful creation/deletion lifecycle. “Blocked” is not a supported execution
status in the current shared type or UI. The earlier plan named it incorrectly;
J08 covers Skipped, which is a distinct supported outcome. A Blocked feature would
need a product decision and implementation before E2E assertions can be added.

## J09 integration boundary

J09 validates local ingestion, native reporting, storage, auth and build history.
It does not dispatch GitHub Actions or post Jira comments. Those integrations are
deferred at the user's request. No live account/session/credential is imported.

Report generation requires a non-manual execution trigger. The test creates its
run through the real API, then `report-fixture.ts` marks only that owned execution
as synthetically GitHub-triggered in the disposable database. Seeding requires the
owned compose project/file, valid IDs, a fixture-named project, and a new execution
without commit, GitHub actor, run ID, repository or workflow. There is no production
bypass, public seed endpoint or actual dispatch. The two versioned archives share
scenario UUIDs but have different outcomes, exposing accidental cross-build writes.

The archives use unique title matching; canonical reference/outline identity edge
cases remain backend contract coverage. J09 is not evidence of real provider
dispatch, OAuth, Jira delivery or failed-only rerun integration behavior.

## Later migration coverage

These rows record the migration journeys and their implemented boundaries. Extend
the fixtures and exact assertions before their owning migrations change behavior.
Passing status applies to the listed assertions, not every possible module feature.

| ID | Priority / owner | Journey, actors and prerequisites | Expected outcomes / consolidation boundary | Status |
| --- | --- | --- | --- | --- |
| J14 | P1 / Identity | Admin adds member → assigns read role → changes role → removes member; member checks project list and direct links | Effective access matches each transition and survives reload; J06 retains the separate API-key revocation assertion | Passing (Nov 5, 2026) |
| J15 | P1 / Management | Member authors reusable scenario and Scenario Outline → references/selects executable rows in a run | Correct example expansion, reference resolution and saved selection; do not duplicate ordinary case editing from J01 | Passing (Nov 5, 2026) |
| J16 | P1 / Management | Member imports local Gherkin fixture containing hierarchy and examples, then inspects created catalog | Folder/case relationships and executable rows match fixture; repeated import follows existing contract. Invalid import/unchanged state remains an independent negative case | Passing (Nov 5, 2026) |
| J17 | P1 / Management + D-01 | Dashboard editor with known catalog/execution evidence configures widgets and filters → saves → reloads | Visible metrics match seeded evidence and layout persists. Stale-revision conflict is independent; rollback/isolation belongs in persistence tests | Passing (Nov 5, 2026) |
| J18 | P1 / D-02 | Authorized backup/restore actor exports representative project → restores → views restored resources | Catalog relationships, memberships, execution references and stored files usable; IDs do not reference source project. Injected restore rollback belongs in backend persistence tests | Passing (Nov 5, 2026) |
| J19 | P1 / D-03 | Member makes business change → authorized audit reader inspects event; outsider attempts read | Correct actor/project/action; forbidden project access denied. Reuse a real change from its owning journey when practical; transactional audit guarantees stay in persistence tests | Passing (Nov 5, 2026) |
| J20 | P1 / Management | Admin/Member manages suite and folder tree → moves/reorders cases → reloads | Hierarchy, order and scope stay correct; project settings persist. Keep moves involving unauthorized target projects independently testable | Passing (Nov 5, 2026) |
| J21 | P2 / Management + Execution + Identity | Authorized actor configures workflow and dispatches → fixture receives payload → results ingested → failed-only rerun | Correct ref/selection/job-plan payload; separate build history; passing evidence retained on rerun. Add deterministic GitHub fixture first; provider failure is a separate negative journey | Passing, Nov 6: `github-dispatch` (dispatch→ingest→failed-jobs rerun→fresh build), `github-stop-sync` and `github-settings` against the stateful GitHub fixture. Provider-rejection and permissions journeys were intentionally not built. [Plan](2026-11-06-e2e-github-jira-delivery.md) |
| J22 | P2 / Intelligence + Identity | Authorized user selects model/profile → generates → reviews → saves cases | Deterministic generated content is saved in correct project and accessible to permitted readers. Model-list/provider/credential fixtures required; no live paid calls | Passing (Nov 5, 2026) |
| J23 | P2 / Intelligence | Knowledge editor uploads document → retrieval-ready state → permitted user chats against it → document deleted | Correct project retrieval, streaming completion and persistence; outsider denied; deleted knowledge follows current retrieval contract. Separate provider timeout/error recovery cases | Passing (Nov 5, 2026) |
| J24 | P2 / Platform + business owners | Authorized actor configures scheduled workflow → deterministic trigger → inspects history → deletes owner resource | Expected execution/history; overlap handled; deleted owner prevents future work. Trigger without waiting for cron; concurrency semantics remain backend checks | Passing (Nov 5, 2026) |
| J25 | P2 / Execution + Identity | Authorized user posts execution evidence/comment to Jira through a deterministic provider fixture | Correct ticket, comment and attachment content; authorization and provider failure behavior; no real Jira message during ordinary local runs | Passing, Nov 6: `jira-delivery` and `jira-fetch` against the stateful Jira fixture, plus an opt-in live Server/Data Center smoke test. Partial-delivery recovery is a product feature and was intentionally not built or tested. [Plan](2026-11-06-e2e-github-jira-delivery.md) |

## Consolidation record

- Merged the successful Member Gherkin/tag/metadata edit/reload/search test into
  J01's project/case/manual-run lifecycle. J01 now performs case writes as a
  regular Member instead of relying on admin privileges.
- Merged read-only/project-scoped API-key checks and explicit revocation into
  J05. J06 independently retains ordinary-member key issuance and live membership
  revocation coverage.
- Removed the outsider spot-check from J01; J03 already covers it more thoroughly.
- Kept invalid writes, distinct roles, anonymous security checks and source-map
  path checks independently runnable. These have distinct failure conditions.
- J09's focused and full-suite runs passed populated overview, all three trees, scenario deep
  links, downloads, replay and history checks. It replaces J10's five unseeded
  route-load tests; J10's anonymous refusal test remains independent.

Maintain these journeys alongside their owning migration workstreams. GitHub
dispatch/reruns and Jira comment delivery remain deferred. Locking/concurrent-write guarantees remain backend persistence
checks, not claims established by these browser journeys.

## Coverage extensions requested after the initial 33-test baseline

User clarification: QA journeys use API setup/verification/cleanup and UI actions.
Priority is browser test-case CRUD, real `.feature` upload, UI search/filter, and
manual plus automated test-run creation/editing. API-only drafts for additional
modules are not counted as completed QA journeys.

The passing baseline above covers the assertions in its files. The following
extensions remain planned until their new assertions pass; the baseline does not
establish complete browser or failure-path coverage for these journeys.

| Journey | Additional scenarios and expected outcomes | Status |
| --- | --- | --- |
| J24 isolation | Actor authorized only in A cannot trigger, edit, delete or read history of B's schedule through A's URL. Payload/project reassignment is refused. Foreign schedule/history/backups remain unchanged. Deleting the owning project prevents future scheduled work. | UI schedule create/edit/trigger/delete and owner-deletion focused run passing Nov 6; isolation regression retained |
| J22 review | Real provider proposal reaches browser review. Edit/select, dismiss/reject, regenerate and save through the UI. Save the returned edited content once, reload it, preserve its project/folder, deny outsiders. | Passing focused UI run, Nov 6 |
| J18 integrity | Representative backup includes execution evidence and stored file bytes. Restore remaps IDs and storage keys, preserves target slug/prefix, leaves source unchanged, and permits protected downloads. Invalid ZIP leaves target unchanged. Exercise restore UI. | Passing focused UI run, Nov 6 |
| J23 isolation | Regular editor uploads local file; project A retrieval excludes a distinguishable B document. Outsider cannot read chat session. Fresh-session retrieval after deletion has no deleted or foreign reference. | Passing focused UI run, Nov 6 |
| J15 resolution | Assert executable referenced steps, selected outline substitutions and frozen snapshots after reusable edits. Missing references follow explicit product behavior. | Passing focused UI run Nov 6, including explicit unresolved-call display and frozen evidence |
| J17 browser | Configure widget/filter/layout through dashboard UI, reload and assert rendered values match seeded evidence. Existing stale-revision check stays independent. | Passing focused UI run, Nov 6 |
| J16 browser | Select import source/destination, preview fixture scenarios, import and reload catalog through UI; retain API replay and invalid-destination checks. | Passing focused UI run Nov 6 |
| J26 review/anomaly | Seed stale case with qualifying automated membership and duplicate measured-run membership; inspect queues and linked runs. Reader cannot promote; Member promotion persists coverage/audit, repeat promotion is skipped, foreign IDs remain unchanged. | Passing focused UI run, Nov 6 |
| J27 archival | Configure disabled policy, seed owned old/recent and excluded runs, trigger deterministically, delete only matching old runs, inspect counts/history, repeat safely and delete policy. Unauthorized/foreign policy calls cannot alter data. | Passing focused UI run, Nov 6 |
| J28 model cards | Personal sentinel BYOK: create/select/chat/cancel-confirm deletion in UI; redact secrets and deny foreign ownership/unknown models. Admin system card: create disabled, enable and set default in UI; disabled card excluded/refused; default cannot be disabled/deleted; fresh browser chat persists its default-model attribution. Personal metadata editing has no UI control. | Passing complete 47/47 run, Nov 6 |

J21 GitHub dispatch and J25 Jira delivery are covered by the fixture journeys recorded in their rows (52/52 full run, Nov 6).

### Priority QA browser journeys

| ID | Action performed through UI | API role | Test mapping | Validation |
| --- | --- | --- | --- | --- |
| J01 extension | Create/read/edit/delete case; search; tag and metadata filter; no-results and clear/reset, against an unrelated control case | Seed membership, tag and control case; read persisted data; cleanup | smoke.spec.ts | Passing in complete 47/47 run (2.5 minutes) |
| J29 | Upload an actual `.feature` file in folder UI; inspect imported plain/outline cases after reload | Existing project/folder fixture, verify imported tags/background/content, cleanup | feature-import-ui.spec.ts | Passing in complete 47/47 run (2.5 minutes) |
| J30 | Create selected manual run with description; rename; cancel/add selection; cancel/remove item; search edited run; cancel/confirm run deletion; reload | Seed two cases, verify persisted run membership, cleanup | test-run-ui.spec.ts, manual test | Passing in complete 47/47 run (2.5 minutes) |
| J31 | Create automated run through details/cases/job assignment; select one outline example; edit future name/description/branch; confirm discard; save/reload settings | Seed suite/workflow/case, verify future configuration and original execution snapshot, cleanup | test-run-ui.spec.ts, automated test | Passing in complete 47/47 run (2.5 minutes) |

### November 6 browser extensions

Focused isolated-stack runs passed AI review/save and knowledge upload/chat/delete,
dashboard configuration plus stale revision, backup restore plus malformed ZIP,
reusable execution snapshots, review/anomaly queues, and archival. The expanded
full suite passed 44/44 on November 6 in 1.9 minutes.

J18 now checks restored execution verdict/notes, remapped attachment keys and exact
protected bytes. Malformed archives return 400 instead of an internal error. J15
exposed live reusable expansion changing old execution evidence; new executions now
capture resolved reusable steps through the existing public catalog contract. Its
five passed steps and verdict survive editing the reusable definition and reload.
J27 uses a guarded disposable-database clock fixture only to age owned runs; policy
creation/editing, triggers, history inspection and cancellation/deletion use UI.

Focused follow-up runs also passed Cucumber Studio browse/review/import, manual
schedule creation/editing/trigger/deletion and owner deletion, audit history in the
reader UI, automated single-example selection and suite/folder creation, renaming,
case moves and drag ordering. J14 now uses separate admin/member browser contexts;
its independent browser contexts passed the full-suite run. Cucumber provider reads remain local,
while browser import uses the real backend adapter and persistence path. Model
picker fixture routing requires the explicit switch and exact sentinel key; its
negative credential-routing contracts are covered by backend tests.

Model-card UI boundaries: personal metadata editing is not exposed in the current
settings page; no nonexistent edit control is claimed. System-card updates cover
enablement and platform default. The system-card journey restores its prior
platform default in `finally` before normal API deletion. Only the null-default
cleanup requires guarded disposable-database access because the public settings
API cannot clear a default back to null. All model selection/default actions under
test use the UI; database cleanup never selects the model being tested.

### Migration baseline validation — November 6, 2026

- **44/44 tests passed**, no skips, **1.9 minutes**, including disposable stack setup/teardown.
- E2E and backend typechecks passed; production backend build passed.
- Relevant backend suites passed **216 tests** across snapshot/run behavior,
  Cucumber import/client and provider model-list contracts.
- Architecture ESLint and dependency graph checks passed; Graphify AST update completed.
- All ten requested remaining journeys (J14–J20, J22–J24) have passing UI lifecycles.
  Independent security/replay/invalid-write checks continue to use HTTP directly.
- Additional review/anomaly, archival and personal/system model-card UI journeys passed.
- GitHub dispatch/reruns (J21) and Jira delivery (J25) now have fixture journeys; see their rows.

Provider fixtures fake only remote dependencies. No paid LLM calls, GitHub dispatch,
real Jira messages, generated credentials or browser evidence are committed.
Latch exploration was unavailable in this environment (bridge access denied/EPERM);
all automated validation used the owned disposable Playwright stack.

## Completed QA extensions — validated November 6, 2026

Detailed implementation and acceptance plan:
[Execution evidence, filters and import errors](2026-11-06-e2e-qa-evidence-filters-import-errors.md).
All three approved areas passed the complete 47/47 run on November 6, with no
skips in 2.5 minutes. E2E/frontend typechecks also passed; relevant frontend suites
passed 177 tests with seven pre-existing skips.

| ID / owning journey | Planned assertions | Status |
| --- | --- | --- |
| J32 manual evidence | UI notes edit/clear, assign/reassign/clear, item/step attachments, preview/exact-byte browser download/delete; reload/persistence, control-item and verdict isolation | Passing complete 47/47 run, Nov 6 |
| J08 filter extension | Each outcome filters actual rows; multi-status union/toggle; search no-results/reset; counts and saved outcomes remain unchanged | Passing complete 47/47 run, Nov 6 |
| J29 duplicate-upload extension | Repeat local feature upload creates fresh cases under current contract, exact per-upload count and unchanged originals | Passing complete 47/47 run, Nov 6 |
| J33 malformed import | Unusable file and invalid outline show errors without saved cases; corrected same-filename retry creates exactly one case | Passing complete 47/47 run, Nov 6 |
| J34 partial import | One-shot second-write failure leaves first case visible after reload; failed-only UI retry creates only the missing case | Passing complete 47/47 run, Nov 6 |

These complete the three approved follow-up areas, represented by extensions and
independent negative journeys. J21 and J25 were completed afterwards (see their rows).
AI failure recovery,
additional dashboard widgets and interactive authentication are explicitly excluded
by the user. Catalog duplicate/export/bulk suggestions are outside this follow-up.

The follow-up plan records preliminary full-run failures and corrections for live
drag-target geometry, initial report-generation readiness and persisted chat model
attribution. All original business assertions remain, and local retries remain
zero. Unusable folder imports now fail before background/tag/case writes.
