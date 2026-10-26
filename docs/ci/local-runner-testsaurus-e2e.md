# Local runner → local Testsaurus (no GitHub)

Exercise ingest, native attempt metadata, and rerun merge using `qa-qax-runner-scripts/run-local.sh` and the POC **ingest matrix** harness (`tests/features/demo/testsaurus_ingest_matrix.feature`).

## Harness cases (POC repo)

| Tag / case | Role |
|------------|------|
| **POC-32** | Always pass |
| **POC-33** | Always fail |
| **POC-34** | Always pass (extra stable green) |
| **POC-40** | Fail on attempt 1, pass when `GITHUB_RUN_ATTEMPT >= 2` |
| **POC-41** | Always fail (stays red after rerun) |

Full matrix in project 5 folder **Ingest Matrix** (`folderId` 5672 locally): **POC-32 … POC-41** (plus POC-42–45 from flaky demo if imported).

In Testsaurus, create or use an automated run whose selection includes those refs (or parent cases with the right outline rows). Sync/import from the POC repo if tags are missing locally.

## 1. Testsaurus (this repo)

1. Postgres up; `npm run dev` (migrations on boot).
2. Create or open an **automated** test run; **start a new execution** (or trigger build and note ids — ingest can follow without waiting on GitHub if you only use local runner).
3. Note **`runId`** and **`executionId`** (URL `?executionId=`).
4. **Settings → API keys**: key with `EXECUTE_TEST_RUNS` on the project.

**Backend storage:** JSON ingest uses `qaReportsArtifact` in MinIO. Local backend must read the same bucket as the runner:

- `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` in `backend/.env` must match the MinIO you use in the POC `.env` (often QA MinIO, not only `localhost:9000`).

## 2. POC project `.env` (qa-qax-automation-poc---py)

Keep your existing Nexus/MinIO/DB secrets. Add or override:

```bash
# Runner branch: codex/testsaurus-outline-contract @ cb064c8+ (checkout qa-qax-runner-scripts beside POC)

# Testsaurus (host URL — run.sh appends /api/v1/runs/ingest)
NV_QA_TESTSAURUS_API_BASE_URL=http://localhost:3001
NV_QA_TESTSAURUS_KEY=tstsk_...
NV_QA_TESTSAURUS_TEST_RUN_ID=<runId>
NV_QA_TESTSAURUS_EXECUTION_ID=<executionId>

# Stable fake GitHub run id for routing + attempt history
# NV config requires a numeric BUILD_NUMBER (int). Use GITHUB_RUN_ID for a string workflow id.
BUILD_NUMBER=9001
GITHUB_RUN_ID=local-harness-9001
GITHUB_RUN_ATTEMPT=1

# Only the harness (comma-separated case tags / base refs)
NV_QA_TESTSAURUS_TEST_CASES=POC-32,POC-33,POC-34,POC-40,POC-41

# Merge reports + POST ingest (run-local defaults SKIP_PHASE_D=1)
SKIP_PHASE_D=0

PLAN_KEY=POC
```

**common-base:** POC `./scripts/run-local.sh` runs `scripts/sync-local-common-base.sh` (default source `../../python/common/qa-common-base---py`, override `QA_COMMON_BASE_ROOT`) into `vendor/nv-common-base` so host `uv` and Docker slim jobs share `feat/junit-tcrefid-attribute`. Set `NV_QA_SKIP_SYNC_COMMON_BASE=1` to use Nexus only.

## 3. Attempt 1

```bash
cd /path/to/qa-qax-automation-poc---py
export NV_QA_REPO_ROOT="$(pwd)"
export GITHUB_RUN_ATTEMPT=1
bash /path/to/qa-qax-runner-scripts/run-local.sh --no-build
```

**Expect:** pytest runs selected cases; Phase D uploads `nv_reports.zip` to MinIO and ingests. Testsaurus: **First run**; passes include POC-14/16; failures include POC-15/22/23.

## 4. Attempt 2 (rerun simulation)

Same `BUILD_NUMBER` / `GITHUB_RUN_ID`, increment attempt:

```bash
export GITHUB_RUN_ATTEMPT=2
bash /path/to/qa-qax-runner-scripts/run-local.sh --no-build
```

**Expect:** restore from MinIO; failed-only selection; POC-22 passes; cumulative counts improve; **Workflow run attempts → Re-run #2**.

## 5. Manual ingest (if Phase D skipped)

```bash
cd "$NV_QA_REPO_ROOT" && zip -qr reports.zip nv_reports
curl -sS -X POST "http://localhost:3001/api/v1/runs/ingest?runId=<runId>" \
  -H "X-API-Key: $KEY" \
  -F "runId=<runId>" \
  -F "executionId=<executionId>" \
  -F "githubRunId=local-harness-9001" \
  -F "githubRunAttempt=1" \
  -F "file=@reports.zip;type=application/zip"
```

## What this does not replace

- GitHub **Re-run failed jobs** and Testsaurus **Re-run failed tests** (needs deployed API or tunnel).
- Proof that production workflow job graph matches local `DEMO-QAX` (use Testsaurus execution layout + real workflow when ready).

See also `docs/superpowers/plans/2026-10-26-reuse-runner-failed-retries.md`.
