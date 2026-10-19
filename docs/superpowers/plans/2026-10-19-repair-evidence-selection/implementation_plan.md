# Failure evidence selection and preparation outcome

RequestFeedback = false

Status: implemented and verified; user-approved Build 10 ingested and investigation running.

## Confirmed cause

Attempt 2 completed successfully but classified neither case as an eligible
automation repair. The collector queried the first 21 attachments globally and
considered only 20, so one case crowded out the other. It missed recorded failure
screenshots 22899 (TC-1574) and 22625/22626 (TC-1645). Screenshot metadata is not
always step-linked, so recent screenshots must be considered when links are absent.

## Changes

- Read bounded metadata separately for each selected case and exact execution.
  Prefer explicitly failed-step evidence, then recent unlinked screenshots and
  useful diagnostic text. Round-robin across cases within the existing 20-object,
  six-image, per-object, and total-byte loading budgets.
- Include bounded, redacted text/csv so failed assertion datatables can be read.
- Prioritize the same case screenshots in the public evidence list and copied
  handoff, while keeping unsupported artifacts available as links.
- Label a needs_human preparation outcome as Fix preparation blocked, reserving
  Draft PR publication failed for jobs that reached the patch publication stage.
- Add ranking, fairness, scoping, budget, and outcome-label regressions, plus a
  read-only replay against job 19's saved attachment metadata.

Files: new backend evidence-selection helper; evidence service and tests; public
case projection and its tests; frontend repair detail and tests. Preserve job 19's
stored findings, usage, and QA-request history. Do not force eligibility, requeue
the job, or create a PR as part of verification. No schema or worker-image change.

## Verification

- Backend evidence selection, evidence service, and repair service: 63 tests passed.
- Frontend repair detail: 14 tests passed.
- Backend and frontend typechecks, backend build, and whitespace checks passed.
- Read-only replay of job 19 selected 20 attachments fairly across both cases,
  including screenshots 22899 and 22625/22626. Public evidence links also expose
  the relevant screenshots first. Job 19's stored history remains unchanged.
- The user approved a separate Build 10 from GitHub run 39196888994. Its initial
  investigation must stop for QA review; fix preparation and PR creation remain
  explicitly triggered by QA.
- Build 10 (execution 182) ingested successfully with 64 passed and two failed
  cases. Repair job 20 was claimed by the worker and Cursor started. The live
  API confirms repairRequested=false and publicationStatus=off.
- Refreshed the AST-only graph with `graphify update .` successfully.
