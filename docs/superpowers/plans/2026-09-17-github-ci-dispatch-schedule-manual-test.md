# Manual test plan — Scheduled GitHub CI dispatch (#120)

Local manual verification for per-test-run GitHub CI schedules (`jobType: github-test-run-dispatch`).

Related: GitHub issue **#120**. Out of scope here: **#121** (date-labeled execution tabs).

---

## Your input (fill in before testing)

Use this section to pin down the environment and fixtures you will actually exercise. Update it before you start the scenarios below.

| Field | Your value |
|---|---|
| **Branch / working tree** | `#120` schedule feature (uncommitted) |
| **Frontend URL** | `http://localhost:3000` |
| **Backend URL** | `http://localhost:3001/api/v1` |
| **Postgres** | compose `localhost:5433` (adjust if using brew postgres) |
| **Tester account** | your login · needs `WRITE_TEST_RUNS` |
| **Super-admin account** | same or separate admin login |
| **Project** | **CX - Customer Service** · id _check URL_ `/projects/:id` |
| **Case Origin folder** | name + id _fill after step 0A_ |
| **Imported case ids** | _fill after import — local `TC-*` refIds, not prod numbers_ |
| **Automated run R1** | **Local dev** · id _fill after step 0B_ |
| **Automated run R2** | **Local dev — Schedule smoke** · id _fill after step 0B_ |
| **GitHub PAT owner** | you (schedule `actorUserId` = your user) |
| **Workflow repo** | `ninja-van/qa-cs---py` · `.github/workflows/run-test.yml` |
| **Suite / workflow** | Suite **New CRM** · workflow **Regression** → `qa-cs---py` / `run-test.yml` _configure in Plans & Workflows if missing_ |
| **Branch** | `testsaurus-local` (or branch you dispatch) |
| **Timezone** | Fixed **GMT +7, Asia Jakarta** (`Asia/Jakarta` in API) |
| **Local pytest artifact** | `/Users/ekkisyam/Workspace/qa/python/teams/qa-cs---py/nv_reports` |
| **Ingest target** | **Dispatch-only** (workflow `NV_QA_TESTSAURUS_API_BASE_URL` → prod) |
| **Notes** | **Local DB only** — do not use MCP (points at prod). Import cases from `.feature` file; local refIds differ from prod `TC-1595` etc. |

### Decisions to confirm

- [ ] Full round-trip ingest back to **localhost** (workflow `TESTSAURUS_URL` / API key pointed at local)
- [x] **Dispatch-only testing** (GitHub ingest may hit prod — OK for schedule UX)
- [x] **Local junit replay** (section K) to complete executions on localhost
- [ ] Other: _describe_

---

## 0. Local fixtures — test cases first, then test runs

**Do this before section A.** Your local env does not have the Case Origin cases yet. Do **not** use MCP or prod ids.

### 0A. Import test cases from `qa-cs---py`

Source file (on your machine):

```text
/Users/ekkisyam/Workspace/qa/python/teams/qa-cs---py/tests/features/web/cs_case_origin.feature
```

This file has **14 scenarios** matching your local pytest run (`nv_reports/junit/junit.xml`).

| Step | Action | Expected | Pass |
|---|---|---|---|
| 0A1 | Open project → **Test cases** tree | Project loads | |
| 0A2 | Under suite **New CRM**, create folder **Case Origin Management** (if none) | Folder exists | |
| 0A3 | Open **folder detail page** (click folder name in tree — URL `/projects/:id/folders/:folderId`) → **Actions** (⋮) → **Import .feature** → pick `cs_case_origin.feature` | Modal **Import complete · 14 test cases**; list shows cases (refresh if needed) | |
| 0A4 | Open each imported case briefly | Titles match pytest (e.g. *Operator can create a new case origin via UI*) | |
| 0A5 | Note **local test case ids** and **refIds** (`TC-*`) in **Your input** | refIds are **local** — e.g. `TC-12`, not prod `TC-1595` | |

Import uses the built-in folder importer (**Actions → Import .feature** on the **folder detail** page — not the test-run page). It does **not** need Cucumber Studio or MCP.

**If import seemed to work but the list is empty:** hard-refresh the page (`Cmd+R`). A refresh bug was fixed in `FolderDetail` — restart `npm run dev:frontend` if you still do not see cases after a successful import modal.

**If import fails:** check for a red banner on the folder page (invalid file / API error). You need **`WRITE_TEST_CASES`** on the project.

**Stable subset for R2** (match by **title** after import):

1. Operator can create a new case origin via UI  
2. Operator can close create dialog via X button  
3. Operator can deactivate an active case origin  
4. Operator can clear the search box  
5. Created case should appear in the Case create origin dropdown  

**Full set for R1** — all **14** imported scenarios.

**GitHub dispatch note:** `dispatchToGithub` sends **local refIds** to the workflow (`testsaurusTestCases`). Prod pytest tags like `@TC-1595` may not match local refIds unless you align them manually. For **#120 schedule testing**, dispatch + Scheduled trigger + Run now are still valid; use **section K** (junit replay by **title**) for local ingest completion.

### 0B. Project automation wiring (once per local project)

| Step | Action | Expected | Pass |
|---|---|---|---|
| 0B1 | **Settings → General** (or project GitHub settings) | `githubRepoOwner` = `ninja-van` | |
| 0B2 | **Settings → Plans & Workflows** → suite **New CRM** | Workflow: repo `qa-cs---py`, file `.github/workflows/run-test.yml`, default branch `master` | |
| 0B3 | **Settings → Integrations** | Your GitHub PAT saved | |

### 0C. Create automated test runs

| Step | Action | Expected | Pass |
|---|---|---|---|
| 0C1 | **Test runs → New** · name **Local dev** · **Automated** · suite **New CRM** | Run created | |
| 0C2 | Select **all 14** Case Origin cases | Subset scope | |
| 0C3 | Workflow **Regression** · branch **`testsaurus-local`** (or your branch) · save | Automation config saved | |
| 0C4 | Repeat for **Local dev — Schedule smoke** with **5 stable** cases only | Second run created | |
| 0C5 | Fill **R1** / **R2** ids in **Your input** | | |

Optional API create after you know local `testCaseIds` (replace `PROJECT_ID`, ids, `TOKEN`):

```bash
curl -s -X POST "http://localhost:3001/api/v1/projects/PROJECT_ID/test-runs" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{
    "name": "Local dev",
    "executionMode": "automated",
    "scope": "subset",
    "testSuiteId": SUITE_ID,
    "testSuiteWorkflowId": WORKFLOW_ID,
    "branch": "testsaurus-local",
    "testCaseIds": [/* all 14 local ids */]
  }'
```

Then open each run → **Next execution → Edit settings** and confirm workflow / branch / cases.

---

## Prerequisites

### Start the stack

```bash
# From repo root
brew services start postgresql@16   # or: docker compose up postgres
cd shared && npm run build && cd ..
npm run dev
```

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Backend | http://localhost:3001/api/v1 |
| Swagger | http://localhost:3001/api/docs |
| Admin schedules | http://localhost:3000/admin/schedules |

### User and project setup

- Log in as a user with **`WRITE_TEST_RUNS`** on the target project.
- **Settings → Integrations**: GitHub PAT configured (`repo`; `read:org` for org repos).
- Project **`githubRepoOwner`** set; suite workflow (repo, file, branch) matches reality.
- **Two automated test runs** (R1 + R2) created per **section 0** — do not assume prod case ids.
- Each run has saved automation config (workflow, branch, cases).

### GitHub ingest caveat

Local dispatch sends the **local `testsaurusRunId`** to GitHub, but ingest URL is controlled by the **automation repo** (`NV_QA_TESTSAURUS_API_BASE_URL` / `TESTSAURUS_URL`), which often defaults to **production**.

For full round-trip on localhost:

- Point workflow repo variable/secret at your local/tunneled API, and
- Use a project API key with **`EXECUTE_TEST_RUNS`**.

Otherwise, verify **dispatch + new execution + Scheduled trigger + schedule history** only. Use **section K** to replay your local `junit.xml` into localhost and complete an execution without changing workflow repo vars.

### Speed tip

Use **Run now** on the test-run schedule panel and **Trigger** on `/admin/schedules`. Do not wait for the next cron tick unless explicitly testing cron timing.

### Automated tests (sanity before manual)

```bash
npm run test:backend
npm run test:frontend
```

---

## Reference — pytest ↔ scenario titles (`nv_reports`)

Local pytest on **2026-09-17** · **14 tests** · **12 passed · 2 failed**. Match imported cases by **title**, not prod id.

| Scenario title | Local pytest |
|---|---|
| Operator can create a new case origin via UI | passed |
| Operator can cancel creating a case origin | passed |
| Operator can close create dialog via X button | passed |
| Operator can edit an existing case origin name | passed |
| Operator can cancel editing a case origin | passed |
| Operator can close edit dialog via X button | passed |
| Operator can delete a case origin | **failed** |
| Operator can cancel deleting a case origin | passed |
| Operator can deactivate an active case origin | passed |
| Operator can reactivate an inactive case origin | passed |
| Operator can cancel deactivation | passed |
| Operator can search for a case origin by name | **failed** |
| Operator can clear the search box | passed |
| Created case should appear in the Case create origin dropdown | passed |

Report paths:

| Artifact | Path |
|---|---|
| JUnit | `…/qa-cs---py/nv_reports/junit/junit.xml` |
| Allure | `…/qa-cs---py/nv_reports/allure_results/` |
| Failed list | `…/qa-cs---py/nv_reports/previous_failed_test_cases/list.yml` |

---

## A. UI — schedule panel and header

Open automated test run detail: `/projects/:projectId/test-runs/:id`.

| Step | Action | Expected | Pass |
|---|---|---|---|
| A1 | No schedule yet | Secondary **Schedule** button in header (not a third primary). **Trigger GitHub Build** / **Re Run** unchanged. | |
| A2 | Click **Schedule** | **Schedule CI** panel expands above Automation configuration. | |
| A3 | Create **Daily · 09:00 GMT +7, Asia Jakarta**, enable, **Create schedule** | Next run + Last fire shown. Header chip e.g. `Daily · 09:00 GMT +7, Asia Jakarta`. No timezone dropdown. | |
| A4 | Click chip | Panel opens. Pause/resume **inside** panel only. | |
| A5 | **Pause** | Chip shows paused; schedule disabled. | |
| A6 | **Resume** | Enabled again; PAT owner = current user. | |
| A7 | **Edit** → Weekly · Mon · 14:30 | Chip/summary update; no raw cron for user. | |
| A8 | **Edit** → Specific days Mon/Wed/Fri | Saves; chip reflects days. | |
| A9 | **Delete schedule** | Header back to **Schedule** button; GET schedule → 404. | |

**Negative:** manual test run — no Schedule CI panel/button.

---

## B. Run now and execution behavior

Use **R1** with working PAT and workflow.

| Step | Action | Expected | Pass |
|---|---|---|---|
| B1 | **Run now** (enabled schedule) | New **execution on same run** (not a new test run). Execution Builds strip unchanged (#121). | |
| B2 | Open new execution | Trigger label **Scheduled**. | |
| B3 | **Trigger GitHub Build** after B1 | Still works; manual execution trigger **GitHub**. | |
| B4 | Edit next execution config, save, **Run now** | Uses **latest** config, not old snapshot. | |
| B5 | While **pending** / **ingesting**, **Run now** again | Skip — no double dispatch. Last fire ≈ skipped overlapping. | |

### Overlap skip SQL helper

```sql
UPDATE test_run_executions
SET status = 'pending',
    "startedAt" = NOW(),
    "finishedAt" = NULL,
    "githubRunId" = '999999'
WHERE id = :currentExecutionId;
```

Then **Run now** → expect skip, not a new execution.

---

## C. PAT failure (schedule stays enabled)

| Step | Action | Expected | Pass |
|---|---|---|---|
| C1 | Enable schedule as **User A** (has PAT) | OK | |
| C2 | Remove/revoke User A PAT | — | |
| C3 | **Run now** | Schedule execution **failed** (PAT error). Schedule **still enabled**. | |
| C4 | Restore PAT, **Run now** | Succeeds without recreating schedule. | |

Optional: **Pause → Resume** as **User B** — B becomes PAT owner.

---

## D. Per-run independence (same project)

Use **R1** and **R2**.

| Step | Action | Expected | Pass |
|---|---|---|---|
| D1 | R1 daily 09:00 · R2 daily 09:05 | Two rows in `/admin/schedules`. | |
| D2 | **Run now** on R1 only | Only R1 new execution. | |
| D3 | **Run now** on R2 | Only R2 new execution. | |
| D4 | R1 in-flight, **Run now** on R2 | R2 still dispatches. | |

---

## E. Admin schedules (ops)

Super-admin → `/admin/schedules`.

| Step | Action | Expected | Pass |
|---|---|---|---|
| E1 | Find R1/R2 jobs | `github-test-run-dispatch`; project visible. | |
| E2 | **History** | completed / failed / skipped from Run now. | |
| E3 | Admin **Trigger** | Same as Run now; payload does not retarget another run. | |
| E4 | Edit cron/timezone/enabled | Allowed; `testRunId` / `projectId` unchanged. | |

No admin create form for this job type.

---

## F. Delete cleanup

| Step | Action | Expected | Pass |
|---|---|---|---|
| F1 | Delete test run with schedule | Schedule gone from admin list. | |

```sql
SELECT id, name, "jobType", payload
FROM schedules
WHERE "jobType" = 'github-test-run-dispatch'
  AND payload->>'testRunId' = ':deletedRunId';
-- expect 0 rows
```

---

## G. API smoke (optional)

```bash
TOKEN="<auth0 bearer>"
RUN_ID=42

curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3001/api/v1/test-runs/$RUN_ID/github/schedule"

curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  "http://localhost:3001/api/v1/test-runs/$RUN_ID/github/schedule" \
  -d '{"recurrence":{"frequency":"daily","time":"09:00","timezone":"Asia/Jakarta"},"isEnabled":true}'

curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3001/api/v1/test-runs/$RUN_ID/github/schedule/trigger"

curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3001/api/v1/test-runs/$RUN_ID/github/schedule/executions"
```

---

## K. Local ingest replay (optional — completes execution on localhost)

Use when **dispatch-only** mode leaves executions **`pending`** because GitHub ingest hits prod.

After **Run now** or **Trigger GitHub Build** on **R1** or **R2** (or a pristine run like **#4**):

1. Mint a project API key with **`EXECUTE_TEST_RUNS`** (Settings → API keys). Key must cover the run's project (or all projects).
2. Replay JUnit with title mapping (pytest names ≠ scenario titles in raw XML):

```bash
export TESTSAURUS_API_KEY='tstsk_live_...'   # full key from Settings

node backend/scripts/ingest-local-junit.mjs \
  --run-id 4 \
  --junit /Users/ekkisyam/Workspace/qa/python/teams/qa-cs---py/nv_reports/junit/junit.xml
```

Example run: `http://localhost:3000/projects/3/test-runs/4` (**Testsaurus Local**, 14 Case Origin cases).

**Raw multipart JUnit** (without title mapping) usually leaves items unmatched because pytest `test_operator_can_…` names ≠ Testsaurus scenario titles. Prefer the script above or JSON ingest with `title` set to the snapshot title.

Manual curl (multipart, same title caveat):

```bash
RUN_ID=4
API_KEY=tstsk_live_...
JUNIT=/Users/ekkisyam/Workspace/qa/python/teams/qa-cs---py/nv_reports/junit/junit.xml

curl --fail-with-body -sS -X POST \
  "http://localhost:3001/api/v1/runs/ingest?runId=${RUN_ID}" \
  -H "X-API-Key: ${API_KEY}" \
  -H "x-idempotency-key: local-replay-$(date +%s)" \
  -F "runId=${RUN_ID}" \
  -F "githubRunId=local-replay" \
  -F "branch=testsaurus-local" \
  -F "file=@${JUNIT};type=text/xml"
```

| Step | Expected | Pass |
|---|---|---|
| K1 | Execution flips **completed** or **failed** (2 failures in junit → expect **failed** on full R1) | |
| K2 | Item statuses match junit (12 pass / 2 fail on R1; 5 pass on R2 subset if you trim junit or use R2 cases only) | |
| K3 | Trigger label stays **Scheduled** (ingest does not change trigger) | |

**Note:** Full `junit.xml` has 14 results. If you ingest into **R2** (5 cases), unmatched junit titles land in **unmatchedTitles**; the 5 selected cases still update. For a clean R2 replay, use a trimmed junit or accept extra unmatched rows.

---

## I. Cleanup

- Delete disposable schedules / test runs.
- Restore PAT and workflow repo variables if changed for local ingest.
- Revert overlap-skip SQL fixtures.

---

## L. Suggested smoke order (~30 min)

1. **0A–0C** — import `.feature`, wire workflow, create **R1** + **R2**
2. A1–A4 on **R1** — panel + header
3. B1–B3 on **R1** — Run now + Scheduled label + manual dispatch
4. K1 on **R1** (optional) — local junit replay → execution **failed** (2 known failures)
5. B5 — overlap skip
6. D1–D4 — **R1** daily 09:00 · **R2** daily 09:05
7. E1–E3 — admin history
8. F1 — delete disposable run + schedule cleanup

---

## M. Out of scope (do not fail #120)

- **#121**: date-labeled execution tabs, larger page size, 30-day strip
- Auto-disable after N PAT failures
- Project-level GitHub token
- New test run per cron tick

---

## Results (fill in after testing)

**Status:**

**Key results:**

-

**Things to note:**

-

**Open issues / bugs:**

-
