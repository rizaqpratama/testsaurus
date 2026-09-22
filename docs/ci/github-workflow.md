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
    G->>G: run tests, write JUnit XML
    G->>T: POST /api/v1/runs/ingest (X-API-Key, junit.xml)
    T->>U: execution flips to completed / failed
```

## 0. The two trigger buttons

| Button | Endpoint | Effect |
|---|---|---|
| **Trigger GitHub Build** | `POST /test-runs/:id/github/dispatch` | Opens a **new** execution (#6 after #5) and dispatches into it. Earlier builds stay in history. |
| **Re Run Build #n** | `POST /test-runs/:id/github/rerun` | Re-dispatches the **selected** execution in place. Its results are reset and overwritten; no new execution, other builds untouched. |

Re-run targets whichever build tab is active — with the `#3` tab selected it re-runs execution #3 even
though #5 is current. The run's own status/branch/commit mirror the *current* execution only, so
re-running an older build never disturbs them.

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
  "ref": "<run.branch, else workflow.defaultBranch, else main>",
  "inputs": {
    "testsaurusRunId": "55",
    "testsaurusRunName": "Nightly regression — Execution #2 (Run #55)",
    "testsaurusProjectId": "5",
    "testsaurusSuiteId": "9",
    "testsaurusTestCases": "POC-3#1,POC-12,POC-13#0"
  }
}
```

`testsaurusTestCases` is the comma-joined selected reference token list. A regular case uses bare
`REF`; a partial Scenario Outline uses `REF#IDX`; and an outline with every row selected collapses
to bare `REF`. Cases with a blank `refId` are omitted. The workflow should derive its marker from
the REF part while retaining the complete token list for row-aware reporting. `testsaurusRunName` is
a display label — feed it to the workflow's `run-name:` so
the Actions list shows which test run and execution each build came from:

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
| `dispatch failed: Unexpected inputs provided` (422) | The workflow doesn't declare every input Testsaurus sends | Declare all five under `workflow_dispatch.inputs`, even unused ones |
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
  `${{ github.run_id }}-${{ github.run_attempt }}` so a re-run ingests as a fresh attempt.
- **`runId` in the query string** for multipart uploads: the scope guard resolves the project from
  `runId` and runs *before* multer parses the body, so a form-field-only `runId` yields
  `403 Cannot resolve project`.
- **`githubRunId`**: send it. Ingest routes results to the execution whose `githubRunId` matches, and
  only falls back to the current execution otherwise. Since every dispatch now opens a new execution,
  this is what keeps a slow job's results off a newer build — and it is what makes **Re Run Build**
  land on the older execution being re-run rather than on the current one.

Two payload flavors:

| Flavor | Request |
|---|---|
| JUnit XML | multipart with `file=@reports/junit.xml`, plus `runId` in the query — easiest for pytest |
| JSON | `{ "runId": 55, "results": [{ "title": "...", "status": "passed", "durationMs": 1200 }] }` |

Valid statuses: `passed`, `failed`, `skipped`, `error`, `other`.

## 3. How results match test cases

For each incoming result, in order:

1. `testCaseId` — exact match against the run's items.
2. `title` — trimmed, case-insensitive, against the item's snapshot title.

Anything unmatched is recorded in `unmatchedTitles` on the ingest record and shown in the UI. Items
that receive no result at all are marked `skipped`. The execution then flips to `failed` if any item
failed or errored, otherwise `completed`.

JUnit `<testcase name="...">` gets normalized before matching: a name shaped `test_a_b__c_d` becomes
`A b - C d`. So for a case titled **Order create - return**, name the test `test_order_create__return`.
If a name doesn't follow that shape it's matched verbatim — the simplest reliable option is to make
the pytest-bdd scenario name equal the Testsaurus title exactly.

## 4. Network reachability

The GitHub runner has to reach the Testsaurus API. A `localhost:4000` backend is unreachable from
hosted runners — use a publicly reachable deployment, a tunnel, or a self-hosted runner on the same
network, and set `TESTSAURUS_URL` as a repo variable accordingly.

## 5. Checklist

- [ ] Project Settings → GitHub: `githubRepoOwner` set (`ninja-van`)
- [ ] Suite → Plans & Workflows: repo name, workflow file path, default branch all match reality
- [ ] Workflow file merged to the repo's default branch, declaring all five `workflow_dispatch` inputs
- [ ] `run-name:` and the input declarations present on every branch you dispatch, not just the default one
- [ ] Triggering user's GitHub PAT set in Settings → Integrations (`repo`, plus `read:org` for an organization, when using a classic PAT)
- [ ] `TESTSAURUS_URL` variable + `TESTSAURUS_API_KEY` secret in the automation repo
- [ ] API key minted with `EXECUTE_TEST_RUNS` on the project
- [ ] Test case `refId`s populated, and test names aligned with the case titles
