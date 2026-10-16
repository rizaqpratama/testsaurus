# One repair investigation and QA report per build

Status: implemented and locally verified. This supersedes the case-selection model in
`2026-10-16-repair-once-per-build.md`.

Local rollout: provide a manual **Investigate this build** button first. Automatic
ingest-triggered queueing stays disabled locally and is enabled explicitly at
deployment, after local verification.

## Product outcome

A regression finishes overnight. Once its final report and evidence upload is
successfully saved, Testsaurus queues one investigation for all recorded failures
in that build. There is no fixed delay or separate repair timing scheduler.
QA opens one concise report with a result for every failed scenario and, when an
automation fix was prepared, one draft PR containing the combined changes.

The unit of work is the **build/execution**, not a user-selected group of cases.
An execution can have one investigation. Internal batches are execution details,
not separate investigations, report cards, or PRs. A completed/stopped build cannot
be investigated again by changing cases, branches, settings, or trigger source.
A new execution is eligible even when its commit or failed cases are unchanged.

### Concrete acceptance examples

| Regression outcome | Repair behavior |
| --- | --- |
| 18 failed/error scenarios | One investigation, all 18 included, one report, at most one draft PR |
| 45 failed/error scenarios | One investigation, internal groups of 20/20/5, one report, at most one draft PR |
| Mixed automation/environment/application failures | Individual findings for every case; only eligible automation defects permit edits |
| Repeated upload/manual trigger for the same build | Return the same investigation; no extra model run or PR |
| Build with no failed/error cases | No repair investigation; show that no repair is needed |
| Missing/incomplete results or uploads | Wait for complete evidence; do not freeze a partial failure list |
| Worker interruption or publishing failure | Recover the same investigation/checkpoint or retry its saved publication |
| Recovery budget exhausted | One incomplete report with blockers and unprocessed cases; no fresh investigation |

“Investigated” and “repair prepared” do not mean tests passed. Validation remains
**Not validated** until QA performs its normal validation outside this change.

## 1. Trigger from the final report upload

The user clarified that 60 minutes was an example, not a requirement. Remove the
delay and the proposed periodic scheduling sweep. Use the existing results-ingest
completion path to queue the repair immediately after the final results and
evidence are durably saved. The existing worker continues to consume queued jobs;
there is no additional timer or scheduler checking whether regression has finished.

- Trigger only for an opted-in automated run with failed/error cases and complete
  final results. A passing build does not queue repair.
- ZIP ingestion already persists an ingest record after attaching that upload's
  artifacts; JSON ingestion persists one after saving its result payload. Put the
  repair handoff after successful final ingestion, not after dispatch or merely
  observing the first failed case.
- Treat the current single complete report upload as the normal completion signal.
  If a workflow uploads shards separately, it must send an explicit final upload/
  completion signal; never treat the first shard as the whole build. Document that
  contract without introducing a manifest orchestration system for single uploads.
- Make final-ingest completion and the repair queue handoff durable and idempotent.
  Prefer creating the investigation and its saved failure scope in the same database
  transaction that records final ingestion, after evidence storage succeeds. If the
  existing transaction boundaries prevent this, use a small transactional outbox
  delivered by the existing queue infrastructure; avoid an in-memory fire-and-forget
  call that could lose a job between ingestion and queueing. Implementation should
  choose the smallest reliable integration after inspecting those boundaries.
- Duplicate upload deliveries and queue retries return the same build investigation.
  Recover queue/worker delivery failures without creating another investigation or
  asking the model to repeat completed work.
- Retain existing request identity, run opt-in, and project authorization checks for
  ingest-triggered work. Do not invent a scheduler account or silently broaden scopes.
- Freeze the complete failure scope and repair configuration when queueing. Later
  settings changes do not redirect or duplicate this investigation.
- Disabling a run pauses queued work/publication and stops active work through the
  existing heartbeat behavior; saved results/checkpoints remain. Re-enabling may
  resume that same queued investigation, not open a fresh one.
- Keep **Investigate this build** as a manual fallback for a fully ingested build.
  It includes every failure and uses the same idempotent queue service. Repeated
  clicks open the existing report. There is no case picker or force-repeat action.
- Remove the old daily repair schedule UI/configuration and processor during this
  coordinated development migration. Retain per-run repair opt-in and avoid queuing
  historical builds merely because the new code is deployed. Existing jobs/PRs stay
  accessible; new final-ingest events trigger the new behavior.

### Local testing and deployment switch

- Add a backend environment switch, `AUTOMATION_REPAIR_AUTO_QUEUE_ENABLED`, default
  `false`. Keep it false in local/dev configuration and example environments. Do
  not infer activation from `NODE_ENV`, deployment detection, or worker presence.
- With the switch off, final ingestion continues normally without automatically
  creating a repair investigation. It must not leave deferred auto-trigger events
  that unexpectedly queue historical builds when the switch is later enabled.
- Show **Investigate this build** in Repair Lab for a fully ingested failed build
  with no investigation. It automatically includes every failed/error case; there
  is no case selection. Retain run opt-in and write-permission requirements, show
  missing-readiness reasons, and disable duplicate clicks while the request runs.
- If an investigation already exists, show **View investigation** and its state
  instead of offering another run. A local retest uses a new execution/fixture,
  rather than weakening the once-per-build rule.
- The auto-queue environment switch gates only the automatic ingest entry point.
  It does not block the authorized manual button, worker processing, or saved-patch
  publication. Existing run opt-out behavior still applies to all of those paths.
- Both entry points call the same build-level service with the same database
  uniqueness, full-build snapshot, worker gates, and publication behavior. Record
  whether the investigation originated from a manual request or final ingestion.
- At deployment, explicitly set `AUTOMATION_REPAIR_AUTO_QUEUE_ENABLED=true` only
  after the coordinated migration/backend/frontend/worker verification. New final
  ingests can then queue opted-in runs automatically. Existing investigations stay
  locked, including ones created manually during testing.
- Local acceptance tests exercise the disabled auto path and working manual path.
  Test the enabled auto path in an isolated fixture configuration before rollout;
  do not turn it on against the user's local regression data just to verify it.

## 2. Enforce one build investigation in the backend/database

Keep `AutomationRepairJob` as the build-level record so existing worker leases,
attempt history, saved patches, and publisher identity can be reused.

- Add a database unique constraint for the canonical investigation's execution
  ID. Scope and authorize that execution through its test run/project before any
  read or mutation. Commit SHA alone is not an investigation identity.
- Manual, ingest-triggered, and duplicate-delivery paths call one idempotent service.
  Concurrent triggers return the same job. Insert the parent, all case snapshots,
  initial progress, and queued event atomically.
- The server discovers every failed/error leaf execution item, including outline
  examples and items lacking a friendly reference. Snapshot before model work;
  never trust a browser-provided subset or editable current case definitions.
- Replace the public `itemIds` input with `executionId` plus supported baseline
  options. Reject obsolete subset requests clearly rather than silently omitting
  cases. Retain baseline defaults from the execution/workflow; do not hardcode
  `master` or allow branch changes to create a second investigation.
- Persist per-case snapshots/results and deterministic batch membership (up to
  20 cases per model context). Add durable batch/checkpoint records tied to the
  same job, rather than creating independently publishable jobs.
- Replace the recent case-reservation eligibility endpoint/table with build
  investigation/readiness/progress data. Migrate its useful history before
  removing it; remove the per-case eligibility UX and corresponding API contracts.
- Return aggregate counts plus paginated/on-demand case details so a large build
  does not make every polling response contain all logs and attachments.

## 3. Diagnose every failure without treating mixed failures as one cause

The current triage schema provides one decision for all selected failures. That
is insufficient for a build containing different causes. Introduce a versioned
worker/report contract with a bounded result for each saved execution item.

Each case records its suspected cause, baseline state, confidence, evidence,
limitation, next action, and preparation outcome. Cases may share a root-cause
group, but group membership cannot replace explicit per-case coverage.

- Validate exact saved item IDs: reject missing/duplicate/foreign case results.
  A case without sufficient evidence receives an explicit unknown/needs-human
  explanation. Never infer a diagnosis just to make coverage appear complete.
- Preserve the existing automation gate per case: high-confidence automation
  defect, evidence, defect still present, no suspected intermittent failure.
  Environment, application/API, test-data, and uncertain cases receive explanations
  without authorizing edits. “Retry recommended” remains advice, not a test rerun.
- Complete read-only diagnosis against the same untouched pinned baseline before
  beginning edits. Unsupported/malformed output cannot authorize repairs.
- Persist accepted case results under the current lease/checkpoint version.
  Recovery reuses accepted results; it does not re-investigate completed cases.
- Track diagnosed, repair-prepared, needs-action, blocked, and unprocessed counts
  separately. A worker/API error is a blocker, not a successful diagnosis.

## 4. Process internal batches in one repair workspace

For 18 failures this is one batch. For 45 it is three internal batches under the
same job. Reuse one checkout and pin the source SHA once on the first claim;
recoveries must not silently fetch a newer branch head.

- Diagnose batches against the immutable baseline, then repair approved cases
  sequentially in one candidate workspace. Later repairs see previously accepted
  edits, avoiding separate patches that overwrite a shared helper or locator.
- Combine related automation fixes where useful. Record which case IDs support
  each prepared change. A diagnosis for one case cannot authorize unrelated edits.
- Save a durable cumulative patch/checksum, batch progress, case results, and usage
  after each accepted checkpoint. Reconstruct the candidate from the pinned base
  and saved patch on recovery, then continue pending work. Reject stale/out-of-order
  checkpoint submissions using the existing lease plus checkpoint fencing.
- If interrupted before a checkpoint, discard that unaccepted batch's edits and
  resume from the last accepted checkpoint within the same bounded recovery budget.
- Retain sandbox boundaries, path restrictions, redaction, source citation checks,
  patch-size limits, and stop-on-lease-loss behavior. Do not run scenarios or expose
  QA credentials as part of diagnosis/repair.
- Account for tokens/time across batches and attempts without counting a saved
  checkpoint twice. Apply configurable bounded total-work limits; if exceeded,
  expose remaining cases as unprocessed and the build as incomplete.

## 5. Publish at most one combined draft PR

Only the build-level publisher can publish; internal batches never publish.

- Publish the final cumulative patch once, after all cases have recorded outcomes
  and all candidate changes pass the existing patch/source policy. An unresolved
  infrastructure interruption leaves an incomplete report and retains the patch
  without automatically publishing an apparently complete build repair.
- No eligible automation edits means no PR, with explanations still available
  for every failure. Mixed outcomes may produce a PR for the automation subset;
  the report/PR must explicitly list cases requiring other action.
- The PR description maps prepared changes to affected cases, lists remaining
  findings, and says validation was not run. Do not claim every failure was fixed.
- Use the existing stable branch/commit/PR recovery mechanism, with the build
  investigation identity. Publication retries reuse the saved patch and PR; they
  do not call the model, regenerate edits, or create another investigation.
- Preserve refusal to publish onto an advanced base or externally modified repair
  branch. Surface a blocker; do not force-push, silently rebase, or rerun the build.

## 6. Present one concise morning report

For a selected build, replace repair-history cards and manual failure checkboxes
with a single build investigation/report. Retain `build` navigation and redirect
old `repairJob` links to that build's canonical report.

Default report content:

1. Build number, investigation state, failed count, and coverage
   progress (for example, **18 of 18 reviewed**).
2. A short outcome: automation changes prepared versus cases needing other action.
3. **View draft PR**, when available; **Not validated** remains explicit.
4. A compact case-outcome list with a short explanation/next action per failure,
   grouped when helpful. Expand evidence for an individual case on demand.
5. **Copy agent prompt** for the complete build or a case, using its saved context
   and the single PR. Keep the full prompt preview collapsed and bounded; a very
   large build must state omitted detail counts and provide links, not silently
   drop cases while claiming complete context.

Keep raw reasoning, attachments, batch processing, attempts, model usage, and
technical logs collapsed. Internal batches never become separate repair cards.
Use `DESIGN.md` and existing UI components. A partial/incomplete investigation
cannot look like “all fixed.” Repeated triggers link to this report, not a case
picker. A passed build simply says no repair is needed.

## 7. Clean up existing development history

The branch is not live and development cleanup is authorized, but preserve useful
artifacts rather than rerunning paid model work.

- Select one canonical investigation per existing build, preferring a published
  PR and then a saved patch/useful diagnosis. For run 116/build 9, retain #10/PR #17.
- Archive duplicate #11/#12 records from the normal report UI; preserve their
  diagnoses/attempts as collapsed historical context and redirect old links.
- Revoke duplicate worker/publication leases and stop their queued work. Archived
  duplicates cannot be claimed, retried, or published by background processors.
- Where different legacy jobs covered distinct cases, combine recorded coverage
  in the canonical report with explicit provenance. Do not claim patch equivalence
  or fabricate missing per-case findings. Label absent historical coverage honestly;
  do not automatically investigate that build again during migration.
- Add the canonical execution uniqueness constraint after normalization. Keep
  applied migrations intact; add a forward migration instead of rewriting schema
  history. Save a local recovery snapshot before cleanup.

## Implementation order and files

1. **Contracts and persistence:** shared repair types/schemas, job/case/batch entities,
   migrations and `database.config.ts`; replace subset queue contract and establish
   build uniqueness/readiness/state transitions.
2. **Ingest-triggered queue:** repair service/controller, final-ingest integration,
   settings DTO/entity/service, and project repair settings UI; remove the daily
   scheduler and use one durable, idempotent build queue path. Add the explicit
   auto-queue environment switch, off locally/default, and document deployment
   activation without changing per-run opt-in.
3. **Worker and gates:** `repair-worker/worker.mjs`, triage/report parsers, worker
   DTO/endpoints, evidence service, checkpoint persistence; enforce per-case gates,
   pinned-source recovery, sequential batching, and cumulative patch acceptance.
4. **Publisher:** publish only the canonical completed candidate; retain idempotent
   recovery and report all unresolved cases in one PR description.
5. **Repair Lab and prompt:** replace history/selection UI and API helpers with the
   single build report, coverage list, progress, evidence, and context-aware prompt.
   Include the manual whole-build button for local testing before enabling auto
   queueing at deployment.
6. **Migration/verification/documentation:** normalize development history, update
   worker/setup docs and graphify, then run the checks below before handoff.

This is one coordinated implementation. Backend, frontend, and rebuilt worker
must use the new protocol together. Stop old workers/backends during cutover;
capability/version checks must prevent an old worker from accepting the new job
shape. No live scenario execution or external PR publication is needed to verify
the implementation; use mocked publishing and controlled local fixtures.

## Verification and release criteria

- End-to-end service/worker fixture for 18 failures: all 18 included automatically,
  one parent, one report, at most one mocked draft PR.
- 45-failure fixture: deterministic 20/20/5 processing, no missing/duplicate case
  outcomes, one workspace/cumulative patch, one mocked publication.
- Mixed-cause fixture: automation edits allowed only for supported cases, other
  failures explained, no false all-fixed/validated status.
- Concurrent ingest/manual/double-click triggers produce one investigation;
  terminal/incomplete builds remain locked. A new execution with the same SHA is
  eligible. Branch/config changes cannot reset an existing build.
- Auto-queue defaults off: a final local ingest creates no investigation, while
  the authorized manual button queues the complete build once. With auto enabled
  in isolated tests, ingestion queues once; a concurrent manual request resolves
  to that same investigation. Enabling auto does not replay old local ingests.
- Ingest-trigger tests for final report/evidence success, failed/partial uploads,
  duplicate deliveries, a separately uploaded final shard, authorization, opt-out/
  re-enable, and no retroactive queueing on deployment. Exercise a crash at the
  ingest/queue boundary and delivery retry to prove work is neither lost nor
  duplicated. No fake-clock delay/scheduling tests are needed.
- PostgreSQL tests for uniqueness, atomic snapshot/checkpoint writes, rollback,
  stale leases, batch fencing, and migration of duplicate/partial legacy history.
- Worker interruption during triage/edit/checkpoint resumes the same build at a
  verified checkpoint; completed cases/usage are not replayed or counted twice.
- Publication retry, base advancement, externally modified branch, empty patch,
  malformed report, patch limit, and exhausted total-work budget remain honest
  report outcomes and never duplicate a PR or weaken the edit gate.
- Frontend tests/browser checks for queued/running/complete/incomplete/no-failure
  states, 18/45-case readability, one report, historical links, prompt copying,
  evidence access, polling preservation, and narrow layouts.
- Shared build, relevant backend/frontend/worker tests and typechecks pass.
  No duplicate report cards for build 9; #10/PR #17 stays accessible.

## Completion notes

- The existing job holds a versioned JSON checkpoint with deterministic batches,
  per-case findings/outcomes, cumulative patch checksum, and attempt usage. Lease
  and revision fencing protect checkpoint writes; separate batch tables were not
  needed. Public responses paginate case details and omit internal checkpoint data.
- Final-ingest readiness and the automatic queue handoff share a transaction.
  Partial uploads use `finalReport=false`; the final upload must contain the complete
  result set. Automatic queueing defaults off and remains off locally.
- Legacy duplicate jobs are archived under one canonical report. Build 9 retains
  repair #10/PR #17 and labels saved historical findings honestly. The retired case
  reservation table remains only for migration rollback, not queue eligibility.
- Verification: 277 backend tests (including isolated PostgreSQL concurrency,
  recovery, and migration checks), 35 frontend tests, and 25 worker tests passed.
  Shared build and backend/frontend typechecks passed. The worker image was rebuilt
  and restarted successfully; graphify was updated.
- Browser verification shows one report for build 9, its existing draft PR,
  **Not validated**, collapsed historical coverage, and automatic triggering off.
  No new regression, real repair/model job, or external PR was created during checks.
- For a live local exercise, use a new execution, finish its complete report/evidence
  upload, then click **Investigate this build**. It includes every failure once.
  Creating that execution is deferred; tell the user before doing so. The historical
  report is not rerun or backfilled with invented per-case findings.
