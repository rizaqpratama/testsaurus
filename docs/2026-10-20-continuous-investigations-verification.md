# Continuous investigation verification — 20 October 2026

Implementation extends the OpenCode worker on `codex/codex-cli-repair-agent-design`.

## Behavior

- New investigations select the first 20 failed/error leaf cases in saved item
  order. All failure snapshots remain available; overflow IDs, counts and case
  labels explicitly identify uninvestigated cases. Repeated triggers and QA fix
  preparation do not expand the selected set. Historical started/completed jobs
  retain their saved state; unstarted review jobs are capped when first claimed.
- PostgreSQL limits locked claims to one row and issues distinct fenced leases.
- The supervised pool defaults to two isolated Node workers, each with a unique
  identity, workspace, sandbox, child-process runner and cancellation boundary.
  Provider permits and observed rate/quota cooldowns are shared within the pool.
- Automatic investigation still requires the existing backend trigger flag and
  run opt-in. It runs after final evidence ingestion, without dependence on a
  nightly schedule. Initial diagnosis remains read-only; fixes/PRs require QA.
- Project-scoped overview offers live and 09:00 Asia/Jakarta cutoff views. Teams
  without an execution are not labeled late. Snapshots use historical attempt
  times and saved coverage, while report links explicitly open the latest report.

## Verification

- Worker tests: 120 passed, including real concurrent child processes, separate
  workspaces, provider admission, cooldown propagation and cleanup after exit.
- Backend repair tests: 203 passed, including 21 PostgreSQL tests. Isolated
  schemas/rolled-back temporary tables verify distinct concurrent claims, capped
  coverage, historical compatibility, cutoff queries and lease fencing.
- Frontend repair/overview tests: 37 passed. Coverage, overflow labels, snapshot
  controls, neutral absence state and QA-requested PR behavior are covered.
- Shared build and backend/frontend typechecks passed.
- Final-ingest automatic trigger tests: 4 passed (targeted selection).
- Hardened account-free container probe: two concurrent sandbox slots passed
  filesystem, credentials, network, image masking and resistant-child cancellation
  checks. Stopping one slot left the other alive. No paid model call or real job
  claim was needed for this probe.
- Browser check reached an existing Auth0 logout confirmation. Its session was
  left untouched; authenticated visual verification remains unavailable here.

## Local activation

The user approved enabling projects 1 (CX – Customer Service) and 2 (Ops Hub –
Sort). The private backend configuration now assigns both projects and enables
automatic queuing for opted-in runs. Existing run opt-ins were preserved.

The backend reloaded the configuration. Before replacing the old single-worker
container, it claimed existing Sort jobs 2 and 3. Both completed unsuccessfully
with `OpenCode returned an invalid structured report; no code change was accepted`.
Both retained the 20-case cap and neither requested publication. They were not
automatically retried. This is an outstanding live report-generation issue;
successful end-to-end model reports are not claimed by this verification.

Follow-up on 21 October: report handling/diagnostics were improved, and job 2's
explicit second attempt completed all 20 findings successfully. See
`docs/2026-10-21-repair-report-recovery.md`; job 3's original failure was preserved.

After those attempts ended, the tested candidate image was activated with the
two-slot pool (Cursor concurrency 2, Gemini concurrency 1). The previous image is
retained locally as `testsaurus-repair-worker:before-concurrency-20261020`.
Both unique slot identities passed startup checks and registered with the backend;
the replacement container remained running with zero restarts.
Concurrent job claims were verified in PostgreSQL tests and concurrent sandbox
execution in the account-free container probe; the real queue was empty at
cutover, so two simultaneous real model jobs were not exercised.
