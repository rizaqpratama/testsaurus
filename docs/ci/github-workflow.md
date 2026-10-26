# Wiring a GitHub workflow to Testsaurus

How an automated test run reaches GitHub Actions and how results get back.
A copy-paste starting point lives at [`docs/examples/github-run-test.yml`](../examples/github-run-test.yml).

## The round trip

```mermaid
sequenceDiagram
    participant U as User
    participant T as Testsaurus
    participant G as GitHub Actions
    U->>T: Trigger GitHub Build
    T->>T: POST workflow dispatch, then open a new execution (status pending)
    T->>G: POST /actions/workflows/{file}/dispatches (ref + 5 inputs)
    G->>G: run tests, write JUnit XML, zip reports
    G->>T: POST /api/v1/runs/ingest (X-API-Key, reports.zip)
    T->>U: execution flips to completed / failed
```

## 0. The two trigger buttons

| Button | Endpoint | Effect |
|---|---|---|
| **Trigger GitHub Build** | `POST /test-runs/:id/github/dispatch` | Opens a **new** execution (#6 after #5) and dispatches into it. Earlier builds stay in history. |
| **Re-run failed tests (N)** | `POST /test-runs/:id/github/rerun` | Creates a failed-only attempt within the current build. Passing results and original evidence are retained. |

Failed-only reruns are available only on the current, completed build with a saved revision and an attempt-capable workflow. Historical builds are read-only. Use a new build when changing source or configuration.

## Scheduled GitHub CI dispatch

On an automated test run, **Schedule CI** configures a per-run cron job (`jobType: github-test-run-dispatch`) that calls the same dispatch path as **Trigger GitHub Build**. Each tick
opens a **new execution on that same run** using the run's latest saved automation configuration
(workflow, branch, commit, selected cases). Manual **Trigger GitHub Build** and **Re Run Build #n**
are unchanged.

- **One schedule per test run.** Multiple automated runs in a project can share or differ in cadence.
- **PAT owner:** cron uses the GitHub PAT of the user who created or last re-enabled the schedule
  (`actorUserId` in the schedule payload). Missing or revoked PAT fails that tick with a visible error;
  the schedule stays enabled and retries on the next tick.
- **Overlap skip:** if the run already has an execution in `pending`, `running`, or `ingesting`, the
  tick is recorded as skipped rather than double-dispatching.
- **Delete cleanup:** deleting the test run removes its schedule so nothing fires afterward.
- **Ops visibility:** schedules appear in `/admin/schedules` (list, history, trigger-now). Edit
  recurrence on the test-run detail page only.

Executions dispatched by cron use trigger `scheduled` so history can distinguish them from manual
clicks.

## Google Chat notifications after ingest

In **Project settings → Notifications**, configure one Google Chat Incoming Webhook for the project.
Then opt in the automated test runs that should notify (default off) from that page. After CI posts
results to `POST /api/v1/runs/ingest` and Testsaurus finalizes the
execution, the backend sends a `cardsV2` summary to the project webhook.

- **One webhook per project.** All enabled automated runs in that project share the same Chat space.
- **Webhook storage:** the URL is encrypted at rest with `INTEGRATION_TOKENS_MASTER_KEY` and is never
  returned by the API. The UI shows only a space hint such as `spaces/AAAAIGq4m5c`.
- **When it fires:** after a new ingest completes (`completed` or `failed`) for an enabled automated
  run. Idempotent ingest replays do not send a second card.
- **Best effort:** a Chat outage is recorded on the run config (`lastError`) but does not fail ingest.
- **Not a GitHub workflow step:** keep PR notifications in repo workflows (for example
  `pr-chat-notifications.yml` in `qa-cs---py`). Do not add a post-CI Chat step to `run-test.yml`.

## Editing the next execution

Open an automated test run and use **Next execution → Edit settings** to change its name,
description, workflow, branch or tag, optional commit SHA, and selected test cases. The test-run type
and suite remain fixed. Saving these settings does not modify a dispatched execution or its results.

**Trigger GitHub Build** uses the latest saved configuration and copies it into the new execution.
**Re Run Build #n** instead uses execution #n's original workflow, repository, branch, commit, and
test-case snapshot. This makes historical builds reproducible even after the future configuration has
changed.

The branch field is a searchable suggestion list backed by GitHub, but it also accepts manual input.
Manual entry is useful for a newly created branch or tag that has not appeared in the API response yet.

## 1. What Testsaurus sends

`dispatchToGithub` (`backend/src/test-runs/test-runs.service.ts`) POSTs to:

```
https://api.github.com/repos/{project.githubRepoOwner}/{workflow.githubRepoName}/actions/workflows/{workflow.workflowFile}/dispatches
```

with body:

```json
{
  "ref": "<run.branch, else workflow.defaultBranch, else master>",
  "inputs": {
    "testsaurusRunId": "55",
    "testsaurusRunName": "Nightly regression — Execution #2 (Run #55)",
    "testsaurusProjectId": "5",
    "testsaurusSuiteId": "9",
    "testsaurusTestCases": "POC-3#1,POC-12,POC-13#0"
  }
}
```

When the automated run configures a Testsaurus execution layout, Testsaurus also sends:

```json
{
  "testsaurusJobConfig": "<full YAML document>",
  "testsaurusJobConfigKey": "QAFM-HDFE"
}
```

Runs without a layout omit both inputs. GitHub rejects undeclared inputs, so add the two optional
`workflow_dispatch` fields before enabling **Configure on this run** on an automated test run.

GitHub caps the whole `workflow_dispatch` inputs payload at 65,535 characters. The largest
committed job config measured (`qa-driver-app---py` `job_configs/QALM-RDLP2E.yaml`, 62 jobs) is
13,080 bytes, and Testsaurus rejects a plan whose YAML exceeds 50,000 characters, so the full
document stays inline as `testsaurusJobConfig`. A run with no plan omits both job-plan inputs
and leaves `vars.NV_QA_JOB_CONFIG` in place.

The write step runs before `write_ci_dotenv.py` and `run.sh`. When both inputs are non-empty it
writes `job_configs/${testsaurusJobConfigKey}.yaml` and appends
`NV_QA_JOB_CONFIG=${testsaurusJobConfigKey}` to `$GITHUB_ENV`. The run step then sets
`NV_QA_JOB_CONFIG: ${{ env.NV_QA_JOB_CONFIG || vars.NV_QA_JOB_CONFIG }}` so `write_ci_dotenv.py`
sees the written file. When either input is empty, that step does not touch `NV_QA_JOB_CONFIG`.

The execution snapshot stores the exact YAML that was dispatched, so **Re Run Build** replays the
same layout even if the next-execution settings changed later.

### Deprecation: repo `job_configs/` authoring

Committed `job_configs/*.yaml` in automation repos is **deprecated** as the configuration source for Testsaurus-driven runs.

| Concern | Testsaurus path | Legacy path (deprecated) |
|---------|-----------------|---------------------------|
| Authoring | Execution layout on the automated test run | Edit YAML in Git |
| Storage | Testsaurus DB + execution snapshot | Committed file |
| CI pickup | `testsaurusJobConfig` → workflow writes ephemeral `job_configs/${planKey}.yaml` | `vars.NV_QA_JOB_CONFIG` |

YAML remains the **wire format** the runner consumes; Testsaurus generates it at dispatch. Reference copies (for example `DEMO-QAX.yaml` in the POC repo) document api/web/mobile shape only. Automation workflows should log a warning when `testsaurusJobConfig` is omitted and `vars.NV_QA_JOB_CONFIG` is used.

### Execution layout (run-scoped job plan)

Configure phases, jobs, and case assignments on the automated test run itself (**Execution layout → Configure on this run**). The dispatched YAML shape matches the POC reference catalog (`job_configs/DEMO-QAX.yaml` — shape only, not dispatch key). See `docs/examples/phase4-poc-job-plan.yaml` for a compiled dispatch example.

- Select test cases first. Every selected executable row must be assigned to exactly one job before save or dispatch.
- `planKey` becomes the YAML `name` and dispatch filename stem (`testsaurusJobConfigKey`). Testsaurus also writes `NV_QA_PROJECT_ID` from the project id.
- Plan `env` holds runner defaults such as `NV_QA_AUTOMATION_MODE` (`api`, `web`, or `mobile`). Serialized YAML sets `NV_QA_TESTSAURUS_PLAN=1`.
- Each job has `name`, `phase` (`P0`–`P4`, default `P2`), required job `env` (`NV_SYSTEM_ID`, `NV_QA_TEST_DATA`), and explicit case assignments (`testCaseId` plus optional Scenario Outline row indexes).
- In the phase & job designer, `NV_QA_TEST_DATA` is shown as a repository picker when the selected workflow has a GitHub repository configured (required before the automated run wizard advances past integration setup). Options come from `tests/data/**/*.yml` on the chosen branch (default `master` when unset). The stored value is the profile stem relative to `tests/data` without the `.yml` suffix (for example `demo` or `sg/foo`). When listing fails or returns no profiles, the picker stays visible but disabled with a message like `No tests/data/*.yml in repo-name@branch`; use **Enter manually** to type a value. Plain text input is used only when the workflow has no repository mapping.
- On dispatch, Testsaurus compiles `NV_QA_TESTSAURUS_REFS` per job from those assignments. `testsaurusTestCases` on the test run stays the whole-run ref list for reporting; the runner reads `NV_QA_TESTSAURUS_REFS` when `NV_QA_TESTSAURUS_PLAN=1`.
- Every automated test run must have an execution layout configured in Testsaurus before save or dispatch. Repo `job_configs` files are no longer used as a fallback.

GitHub secrets and runner vars stay in the workflow. Testsaurus does not store them. When the
written file has `NV_QA_TESTSAURUS_PLAN=1`, `run.sh` runs one phase before starting the next
(`P0` through `P4`, then any other label in file order). Jobs inside a phase still share
`MAX_PARALLEL`. If a phase has failing jobs, later phases still run; the workflow exits non-zero
after Phase D when any job failed. Files without the marker keep today's single loop.

Automated test runs show a read-only **Execution plan** panel with phase order when a layout is configured (Results tab shows the dispatched snapshot; Settings shows the next-dispatch preview).

Dispatch inputs stay `testsaurusJobConfig` and `testsaurusJobConfigKey`.

`testsaurusTestCases` is the comma-joined selected reference token list. A regular case uses bare
`REF`; a partial Scenario Outline uses `REF#IDX`; and an outline with every row selected collapses
to bare `REF`. Cases with a blank `refId` are omitted. The workflow should derive its marker from
the REF part while retaining the complete token list for row-aware reporting.

### Examples-row index (`REF#IDX`)

`IDX` is the zero-based source position across every Examples table in the outline.
Testsaurus, the runner and JUnit emission use that same positional identity.

Two authoring forms are supported:

- Keep the full `Scenario Outline:` and let Testsaurus select rows such as `REF#0,REF#2`.
- Flatten the desired rows into plain `Scenario:` blocks tagged explicitly with `@REF#0`, `@REF#2`.

The `_idx` Examples column is retired. Remove it from existing features. If removing it would
change a row's identity, either restore the full positional outline or flatten the selected rows
with their original tags. Do not remove rows from a positional outline and expect later indexes
to stay unchanged. Features that still contain `_idx` receive a migration error.

`testsaurusRunName` is a display label — feed it to the workflow's `run-name:` so the Actions list
shows which test run and execution each build came from:

```yaml
run-name: ${{ inputs.testsaurusRunName || 'QA Run Test' }}
```

For a **new** build the label names the execution the dispatch is about to create; for **Re Run Build**
it names the execution being re-run. `run-name` is read from the workflow file on the **dispatched
ref**, so a branch that hasn't received the change keeps showing the plain workflow name.

The dispatch and branch picker use the **triggering user's** GitHub PAT (Settings → Integrations).

- **Classic PAT:** enable the single `repo` scope. Classic tokens do not show separate Metadata,
  Contents, Actions, or Checks permissions; those names exist only in the fine-grained token UI.
  For a classic token, `repo` covers access to private repository contents, branch discovery,
  workflow discovery and dispatch, and check-run publishing. Add `read:org` when the configured owner
  is an organization. The `workflow` scope is not required unless the token itself will add or modify
  workflow files. If the organization uses SSO, authorize the token for that organization.
- **Fine-grained PAT:** select the automation repository and grant Metadata read, Contents read,
  Actions read/write, and Checks read/write. Organization access may also require administrator
  approval.

Without repository access, GitHub commonly reports `404 Not Found` on dispatch, exactly as it does
for a missing workflow.

### Three things that make GitHub reject the dispatch

| Symptom in Testsaurus | Cause | Fix |
|---|---|---|
| `dispatch failed: Unexpected inputs provided` (422) | The workflow doesn't declare every input Testsaurus sends | Declare all five core inputs under `workflow_dispatch`, plus `testsaurusJobConfig` and `testsaurusJobConfigKey` when job plans are used |
| `dispatch failed: Not Found` (404) | The workflow file isn't on the `ref` being dispatched, or the path/repo in the suite mapping is wrong | Match the file path exactly and make sure it exists on that branch |
| `dispatch failed: ... does not have workflow_dispatch trigger` | `on:` lacks `workflow_dispatch` | Add the trigger, and merge it to the repo's default branch |

> GitHub only lists a workflow as dispatchable once the file exists on the repository's **default
> branch**. Adding `workflow_dispatch` on a feature branch alone is not enough — merge it first,
> then dispatch other branches via `ref`.

## 2. What the workflow must send back

`POST /api/v1/runs/ingest` — an ordinary scope-guarded route (see
[auth-and-rbac.md §3.5](../auth-and-rbac.md)). There is no shared ingest secret any more.

- **Auth**: `X-API-Key: tstsk_live_...`, from a key holding `EXECUTE_TEST_RUNS` on the run's project.
  The default scopes for a new key do **not** include it — mint the key with explicit scopes.
- **Idempotency**: required, via the `x-idempotency-key` header or an `idempotencyKey` field. A repeat
  of the same key returns the earlier result instead of re-applying it. Key on
  the report digest and execution/attempt identities. Native GitHub re-runs do not allocate another Testsaurus attempt; use the Testsaurus failed-test action.
- **`runId` in the query string** for multipart uploads: the scope guard resolves the project from
  `runId` and runs *before* multer parses the body, so a form-field-only `runId` yields
  `403 Cannot resolve project`.
- **`githubRunId`**: send it. Ingest routes results to the execution whose `githubRunId` matches, and
  only falls back to the current execution for legacy builds. Attempt-capable builds require explicit executionId and executionAttemptId and never use this fallback.

Transport is a **reports zip** only. Post it as multipart `file=@reports.zip` with `runId` in the
query string, or send a `qaReportsArtifact` storage key when the zip is already in object storage.
The zip must contain at least one JUnit XML file with test results; a zip with no results is
rejected. Optional Allure `*-result.json` files inside the zip are matched and attached to the same
items.

| Transport | Request |
|---|---|
| Multipart upload | `file=@reports.zip` plus `runId` in the query |
| Object storage | `qaReportsArtifact` field with the storage key of a reports zip |

Valid result statuses inside the JUnit XML: `passed`, `failed`, `skipped`, `error`, `other`.

## 3. How results match test cases

An explicit `tcRefId` is authoritative: `@REF#IDX` identifies an outline child and `@REF`
identifies a plain item. Testsaurus strips the leading `@`. Invalid, foreign, duplicate and
ambiguous explicit refs never fall through to another item's case ID or title.

Only identity-less legacy results may match by a unique `testCaseId`, followed by a unique exact
trimmed, case-insensitive title. No fuzzy title matching is used.

For legacy builds without attempt identities, when automation reports exactly one indexed row for a unique plain Testsaurus item with no
selected children in that family, its real outcome is attributed to that item and drift is recorded.
If an exact plain result also exists, it takes precedence regardless of report order and the row
remains unattributed. Multiple rows or equally strong competing claims stay unattributed; they
never overwrite an item. Unresolved drift keeps the execution/check red, including passing rows.

In the legacy ingest path, selected items with no evidence become synthetic skips. Explicit JUnit `<skipped>` remains skipped.
An unreported child is still skipped when only its siblings reported. A plain family result cannot
identify an expanded child; those children remain `not_executed`. Unselected rows are absent.

Managed builds use strict attempt matching: each result must identify exactly one selected
`tcRefId`. Missing, duplicate, or unexpected refs remain diagnostics; previous outcomes are retained.
A callback must upload the raw reports ZIP or identify a stored `qaReportsArtifact`, so cumulative
reports can always be rebuilt from the accepted evidence.

The latest ingest diagnostics are exposed on run/execution responses and the results page.
GitHub and notifications explain unattributed outcomes separately from selected-item counts;
failed/error evidence is retained in the conclusion without inventing failed or skipped items.
Same-key replay preserves the completed ingest rather than applying outcomes again.

### Selection and emission prerequisites

Use common-base 0.3.49 with the updated runner for positional row selection. The catalog and
selected YAML carry `feature_file`, `pytest_func_name` and `outline_idx`; pytest consumes that
identity so duplicate rendered titles and identical Examples rows remain separately selectable.
The producer resolves positional identity from pytest's parameter index. The internal `outline_idx`
metadata remains; it is separate from the retired `_idx` Examples column.

Automation may also flatten rows into plain `Scenario:` blocks tagged with the complete `@REF#IDX`.
When no positional outline rows exist for a base ref, the runner selects the unique exact row tag.
Duplicate exact tags and mixed plain/outline base families are reported as drift. Valid tokens from
other families can still run during partial selection.

### JUnit identity example

```xml
<testcase name="feed apple" tcRefId="@POC-3#0" time="1.23"/>
```

Emit `tcRefId` from the complete `testsaurusTestCases` token list the workflow received at dispatch.
Strip `#IDX` only when building a pytest marker expression; keep the full token when writing JUnit.

### Title fallback detail

When matching falls through to title, `<testcase name="...">` is normalized for pytest-style names:
a name shaped `test_a_b__c_d` becomes `A b - C d`. For a case titled **Order create - return**, name
the test `test_order_create__return`. If a name does not follow that shape it is matched verbatim.
Prefer `tcRefId` over title matching whenever possible.

## 4. Network reachability

The GitHub runner has to reach the Testsaurus API. A `localhost:4000` backend is unreachable from
hosted runners — use a publicly reachable deployment, a tunnel, or a self-hosted runner on the same
network, and set `TESTSAURUS_URL` as a repo variable accordingly.

## 5. Checklist

- [ ] Project Settings → GitHub: `githubRepoOwner` set (`ninja-van`)
- [ ] Suite → Plans & Workflows: repo name, workflow file path, default branch all match reality
- [ ] Workflow file merged to the repo's default branch, declaring all ten managed-plan `workflow_dispatch` inputs
- [ ] `run-name:` and the input declarations present on every branch you dispatch, not just the default one
- [ ] Triggering user's GitHub PAT set in Settings → Integrations (`repo`, plus `read:org` for an organization, when using a classic PAT)
- [ ] `TESTSAURUS_URL` variable + `TESTSAURUS_API_KEY` secret in the automation repo
- [ ] API key grants `READ_FOLDERS`, `READ_TEST_RUNS`, and `EXECUTE_TEST_RUNS` on the project
- [ ] Test case `refId`s populated
- [ ] Workflow zips JUnit XML into `reports.zip` and posts it to ingest
- [ ] Each JUnit `<testcase>` carries `tcRefId="@REF#IDX"` from the dispatch token list


## Failed-only build attempts (protocol v1)

Failed-test reruns are automatic for new builds; there is no execution setting to enable them. Testsaurus adds the managed protocol marker `NV_QA_TESTSAURUS_ATTEMPTS=1` when compiling the dispatch plan, including for existing run configurations. Deploy the compatible runner and workflow together with this change. The qa-sort integration workflow demonstrates the complete wiring. Historical builds retain their original protocol and provenance.

The workflow accepts three additional inputs: `testsaurusExecutionId`, `testsaurusExecutionAttemptId`, and `testsaurusSourceRevision`. Forward them as `NV_QA_TESTSAURUS_EXECUTION_ID`, `NV_QA_TESTSAURUS_EXECUTION_ATTEMPT_ID`, and `NV_QA_TESTSAURUS_SOURCE_REVISION`. Checkout test source at the supplied revision, falling back to the workflow SHA only for the initial build. Report the actual source revision. The runner callback includes executionId, executionAttemptId, sourceDigest, GitHub provenance, and its retained raw ZIP reference.

Testsaurus freezes exact refs and their original job ownership. A rerun intersects each original job's refs with current failed/error leaves, drops empty jobs/phases, and preserves surviving job configuration, phase order, and parallelism. `NV_QA_TESTSAURUS_PHASE_ORDER` carries the explicit saved order; old plans without it retain legacy P0–P4 ordering. Each attempt uses separate workspaces/storage and bypasses legacy archive restoration and skip markers.

Upload attempt delta reports unchanged. The backend retains raw bytes, applies only uniquely matched selected refs, and records immutable attempt results. Missing refs retain previous outcomes; duplicate/extra refs remain visible diagnostics. A duplicate digest is idempotent; different bytes cannot replace a finalized attempt. Late attempts cannot overwrite newer attempts. The workflow finalizer calls `POST /test-runs/:id/executions/:executionId/attempts/:attemptId/finish` to close an interrupted attempt with existing outcomes intact; a delayed callback can recover it only before another attempt is reserved.

After ingest succeeds, run `uv run python qa-scripts/compose_attempt_reports.py --output nv_reports/cumulative`. The command fetches accepted manifests/raw bundles, merges canonical JUnit results, combines Allure retry evidence, runs the installed Allure CLI, and publishes the cumulative report. It can be rerun independently after report-generation failure. The runner API key needs both READ_TEST_RUNS and EXECUTE_TEST_RUNS. The helper `patch_github_workflow.py` adds input declarations; source checkout, environment forwarding, cumulative publication, and finalizer steps also need the integration workflow changes.

A build with 30 passes and 20 failures runs only the 20 failures. If they recover, the build and cumulative reports show 50 passes. The original attempt remains available. Cumulative JUnit contains 50 canonical refs; Allure retains the earlier 20 failures under Retries. Generated HTML is never used as a merge input. Legacy builds without raw bundles cannot reconstruct complete cumulative Allure reports; start a fresh baseline build.
