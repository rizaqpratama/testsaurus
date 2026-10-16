# Codex automation repair worker

The repair worker is an optional Docker Compose service that runs alongside Testsaurus. It is a separate Compose project, has no network attachment to the application/database/object-storage stacks, and calls only the Testsaurus API. It receives a dedicated worker token and a read-only GitHub token. Its Codex CLI account cache is held in a separate named volume.

## Current behavior

After opting in on the test run, the UI can create a durable repair job from failed cases in an automated execution. The worker claims the job, fetches the configured base branch (or the failed execution commit when selected) and records the exact checkout SHA, gives Codex CLI a clean copy of the automation repository and selected failure evidence, and first performs read-only classification. Only a supported automation-defect decision permits a separate code-repair pass. Evidence includes case snapshots, step statuses, redacted errors, up to 30 recent matching scenario results, bounded text attachment contents, and up to six PNG/JPEG/WebP screenshots. Unsupported or unreadable attachments are listed as limitations. Historical results include repository, commit, configuration version, and execution-plan digest so results from different contexts are not mistaken for controlled retries. The candidate process runs as a separate unprivileged user without Git metadata or the worker/GitHub tokens. The worker accepts changes only under `src/` and `tests/`.

This worker does not reproduce or validate the QA case. Accepted fixes automatically queue a draft PR using the backend’s platform GitHub identity. Testsaurus shows publishing progress, errors/retry, and the draft PR link; code changes are reviewed in GitHub. Publishing does not imply a successful fix. QA endpoint/data profiles and exact scenario selection still need provisioning.

## Provisioning on the VPS

1. Configure `AUTOMATION_REPAIR_WORKER_TOKEN`, `AUTOMATION_REPAIR_WORKER_PROJECT_IDS` (comma-separated project IDs), and `AUTOMATION_REPAIR_WORKER_REPOSITORIES` (comma-separated `owner/repo` pairs, or `*` for workflow repositories within those assigned projects) in the Testsaurus backend environment and restart the backend. Configure `AUTOMATION_REPAIR_GITHUB_TOKEN` in the backend environment for draft PR publishing (see below). Missing assignments prevent queue claims. Generate a unique high-entropy value for this service; it is not a model API key.
2. Create a fine-grained GitHub token covering the QA repositories configured in your workflows, with only **Contents: read-only** permission. The worker cannot reuse credentials saved on the host machine, and private repositories require authentication when cloned from Docker. Do not give the token write or workflow permissions.
3. Copy `.env.repair-worker.example` to `.env.repair-worker` on the VPS. Set the Testsaurus API base URL, the same worker token, and the read-only GitHub token; review the pinned `CODEX_CLI_VERSION` before building.
4. Build the worker image:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml build repair-worker
   ```

5. Sign the Codex CLI in once using the service's persistent volume. Use the account/device login flow supported by the installed CLI version; no `OPENAI_API_KEY` is configured for the agent:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm -it repair-worker gosu codex codex login --device-auth
   ```

   Complete device sign-in yourself using the instructions printed in that terminal. Do not share its device code or copy the account cache into the application container or repository.
6. Verify the runtime before starting the polling service:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm repair-worker node /app/worker.mjs --check-runtime
   ```

   This checks Git, the stored Codex session, allowed writes in a disposable candidate workspace, denied writes outside it, and the absence of worker credentials and effective capabilities in the sandbox. The same preflight runs on every worker startup; failed preflight prevents queue claims.
7. Start the service and watch its logs:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml up -d
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml logs -f repair-worker
   ```

   The worker polls the queue and remains idle when no eligible jobs exist. `restart: unless-stopped` brings it back after a host reboot. The daemon holds an exclusive lock in its Codex auth volume so another daemon using that account cache cannot claim jobs concurrently. Preserve the named `repair_codex_auth` volume across container replacements: ordinary rebuilds/restarts do not require another sign-in. Sign in again when the session expires or is revoked, the volume is deleted, or the worker moves to a new host. Rotate expired GitHub tokens in `.env.repair-worker` and recreate the service with `up -d` to apply them.

The worker accepts repositories derived from test-run workflows and execution snapshots. Optionally restrict its capability with a comma-separated `REPAIR_ALLOWED_REPOSITORIES=owner/repo,owner/other-repo` environment value. Leave it empty to accept workflow-derived repositories within the backend’s assigned projects/repositories. The worker-advertised list can narrow the server assignment, never expand it. Latest-branch jobs receive their SHA after checkout; execution-commit jobs require a complete SHA before queueing. It does not mount the Testsaurus repository, database credentials, MinIO credentials, Docker socket, application `.env`, or QA environment credentials. Its candidate process can access the Codex account cache needed to run Codex; use a trusted private repository and restrict access to the worker host.

The image includes `bubblewrap` for Codex's Linux workspace sandbox. Compose uses a syscall allowlist that permits its unprivileged namespace setup; source and license attribution are in `repair-worker/THIRD_PARTY.md`. The trusted wrapper retains only the capabilities needed to prepare/clean up files and switch users. The Codex subprocess has no effective capabilities. Privileged mode, SYS_ADMIN, and unconfined seccomp are not enabled.

Some VPS hosts also restrict user namespaces through AppArmor or kernel settings. If preflight fails there, configure a host-specific AppArmor profile that permits the worker's nested namespaces, then rerun preflight. The upstream [Codex Security container guidance](https://github.com/openai/codex-security/blob/main/docker/README.md#sandbox-and-lifecycle) describes scoped AppArmor setup. Do not disable Codex's sandbox or use full-access mode to bypass a host restriction.

## Local setup

Run the backend with `AUTOMATION_REPAIR_WORKER_TOKEN` and its server-side project/repository assignments set. For project 1, use `AUTOMATION_REPAIR_WORKER_PROJECT_IDS=1` and `AUTOMATION_REPAIR_WORKER_REPOSITORIES=*`. Copy the example environment file, set `TESTSAURUS_REPAIR_API_URL=http://host.docker.internal:3001/api/v1`, set a fine-grained GitHub token covering the configured QA repositories with **Contents: read-only**, and review the pinned Codex CLI version. Sign in to Codex in its named volume before queuing a job. Credentials saved on the host are not passed into the isolated worker container.

Without a running worker, jobs remain queued. A missing Codex session or failed sandbox preflight prevents worker startup and is reported in its logs. A failed GitHub clone is reported on the claimed job. The current worker does not consume LLM provider API keys or use Testsaurus' model-card system.

## Configuration in Testsaurus

Open **Project Settings → Repair agent** (`/projects/<id>/settings/repair-agent`). Project members with test-run write permission can configure:

- An optional base-branch override. Leave it blank to inherit each execution’s workflow branch. Previously saved explicit overrides are preserved.
- **Latest base branch** (default): fetch current code and pin its actual SHA. Older failures can already be fixed; the agent should avoid unnecessary changes.
- **Failed execution commit**: repair the original revision. The execution must record a full SHA or link to an accessible Actions run.

Draft PR publishing is standard for every accepted code fix. There is no project PAT input or publishing opt-out; the page shows whether the platform publishing credential is configured. This status checks local configuration only; repository permissions are checked when publishing.

### Platform publishing identity

Set `AUTOMATION_REPAIR_GITHUB_TOKEN` in the **backend** environment (`backend/.env` for local development, root `.env` for Docker Compose). For now this is the operator’s GitHub token covering the workflow repositories, with **Contents: read/write** and **Pull requests: read/write**. Complete any organization approval and restart/recreate the backend after changing it. The token is never returned by the settings API, stored per project, or sent to the Docker worker or Codex. The worker’s separate read-only cloning token stays in its own environment.

Credential resolution is isolated in `AutomationRepairPublishingCredentials.tokenForRepository(repository)`. A future GitHub App can replace this implementation with repository installation-token resolution; App authentication is not implemented yet. There is no fallback to user integration credentials.

Run database migrations before starting the updated backend. `UsePlatformRepairPublishing1791880000000` drops the old project `publisherToken` and `autoPublishDraft` columns. Configure the backend token first; previously stored project credentials are discarded, and rolling back the migration cannot recover them. Other integrations still use `INTEGRATION_TOKENS_MASTER_KEY`; this change does not remove that configuration.

The page reports worker online status from queue polling and job heartbeats. Closing the page does not stop processing. The application does not start Docker or perform Codex account sign-in: provision the independent service once using the commands above.

The backend checks the proposed text patch against the pinned Git tree and publishes only files under `src/` or `tests/`. It creates `testsaurus/repair-<job-id>` and a draft PR targeting the job's saved base branch. It never force-updates an existing branch. Publication failures retain the patch; use **Retry draft PR** in Repair Lab after the administrator fixes platform configuration or permissions. No new AI investigation is needed. Retries reuse the saved commit, branch, and PR where present.

Every newly accepted fix queues publication, even if publishing is not configured yet. Missing configuration becomes a visible publishing failure and retains the fix internally for retry. Non-repair triage outcomes create no PR. Existing unpublished repairs retain a **Retry draft PR** action; they are not bulk-published during migration. Public job and attempt responses do not include patch diffs. Draft descriptions disclose that QA validation has not run. The publisher runs in the Testsaurus backend on a five-second interval; the Codex agent remains in its separate background Docker service.

### Repository selection

Repository configuration stays in **Plans and Workflows** and each test run's selected workflow. Repair settings show those repositories together with repositories recorded by earlier executions. There is no second repository field to keep in sync.

A repair job snapshots the failed execution's owner/repository and branch. Later workflow edits never redirect that job to another repository. In latest-branch mode only, an execution without repository metadata can use the test run's configured workflow and the project's GitHub owner. Commit-based mode requires recorded repository provenance to avoid applying a historical SHA to a newly configured repository. The publisher always uses the repository and branch saved on the job.

Publishing uses the backend’s platform GitHub credential, without a fallback to personal integration credentials. It must cover every workflow repository that needs draft PRs; repository access is checked during publication. The worker's separate read token must likewise cover repositories it clones. A classic `repo` token includes write access and cannot replace a fine-grained read-only token with equivalent least privilege.

### Opt in per test run

Repair is **off by default** for new and existing test runs. While creating an automated run, check **Enable repair agent** in Run details. For an existing run, open **Settings → Edit settings**, choose **Enable repair agent**, and save. Manual runs cannot opt in.

Platform publishing configuration and project base-branch overrides do not enable any test run. Enable or disable repairs only on the individual test run. Once a run is enabled, use **Queue repair** for its selected failed cases; opting in itself does not dispatch a job.

Turning a run off prevents new queue requests and worker claims, pauses queued jobs and draft PR publication, and stops an active Codex repair on its next heartbeat. Completed patches and published PR links remain in the history. Re-enabling permits paused queued jobs and pending publication to resume. The API persists this choice as `repairAgentEnabled` on the test run; omitted creation values default to false, and omitted update values preserve the stored choice.

### One investigation per build

Repair Lab has one report per execution. **Investigate this build** automatically
includes every failed/error leaf case, including outline examples; there is no
case picker. Completed results and the final reports/evidence upload are required.
Repeated manual or automatic requests return the same investigation, even if the
branch/settings changed. A new execution can be investigated again, including
when its SHA is unchanged. The old investigation-retry endpoint returns a conflict.

Builds above 20 failures use internal groups of at most 20. The worker diagnoses
each case independently against the same pinned source, then prepares eligible
automation changes sequentially in one workspace. Environment/application/data
findings do not authorize edits. Accepted checkpoints retain case findings,
cumulative patch checksum, progress, and per-attempt usage. Lease recovery resumes
pending work without repeating completed batches or counting accepted tokens twice.
These internal groups never become separate report cards or PRs.

There is at most one combined draft PR for accepted automation changes. Every case
has its own finding/preparation outcome; unresolved cases stay explicit. A failed
or interrupted investigation remains incomplete with unprocessed cases visible.
Publication retry reuses the saved patch/PR without calling the model. Source
advancement and external branch changes still block publication. Nothing here
runs QA scenarios or marks the proposed repair validated.

Legacy duplicate reports are archived under their canonical report. Old links
redirect there; known case coverage/provenance and historical diagnoses remain
available without another model run. Run 116/build 9 keeps #10 and PR #17; #11/#12
no longer appear as separate report cards.

### Classify before editing

**Classify failures** queues read-only triage. It records a suspected cause (automation, API/application flow, environment, test data, unknown), repeatability, agent confidence, recommended action, reasoning, evidence, and limitations. These are hypotheses from recorded evidence, not reproduction results.

A **Retry recommended** decision contains reasoning only. It finishes the investigation without running or dispatching any scenario, changing the original result, preparing a patch, or publishing a PR. Application/API, environment/data, and insufficient-evidence decisions also stop before editing.

Code repair requires a high-confidence automation defect with cited evidence and no suspected intermittent failure. The backend enforces that decision for edit phases, patch completion, and PR publication. The worker uses a separate `read-only` Codex sandbox for triage, verifies that repository files were unchanged, persists the decision, and only then enters the existing workspace-write repair stage. A repair report that contradicts the automation diagnosis is sent for human review without accepting a patch. Accepted patches and PRs remain unvalidated; this change does not provision QA reproduction.

Deploy the backend migration and rebuilt worker together. Workers predating this protocol cannot submit new patches without triage. Legacy patches and published PR links remain available in history; unpublished legacy patches do not bypass the new publishing gate. No new model API key or GitHub workflow permission is required for classification.

## Automatic triggering and local testing

`AUTOMATION_REPAIR_AUTO_QUEUE_ENABLED=false` is the default. Keep it off locally
and use **Investigate this build**. Enable it explicitly in the deployed backend
only after deploying the migrations, frontend/backend, and rebuilt protocol-v2
worker together. Existing daily repair timing controls/processors are retired.
There is no 60-minute waiting period or additional regression-completion polling.

With the switch enabled, final result ingestion queues the build after its result
and evidence persistence succeeds. Readiness, the completed ingest record, and the
optional job insertion share a database transaction. The authenticated ingest
identity is recorded on the job; per-run opt-in still applies. An old duplicate
upload does not start repair when the switch is enabled later.

The normal upload is one complete final report (`finalReport` defaults to `true`).
For separate shard uploads, send `finalReport=false`; the last upload must be a
complete aggregate report with `finalReport=true`, after evidence is available.
An earlier shard never makes the build repair-ready. ZIP attachment upload failure
leaves final ingestion unacknowledged so it can retry. No historical build is
queued merely by deploying or enabling the flag.

Manual request: `POST /test-runs/:runId/automation-repairs` with `executionId` and
optional `sourceMode`/`baseBranch`. `itemIds` requests are rejected. Both entry
points use build uniqueness in PostgreSQL. Manual investigation requires test-run
write permission; ingestion retains its existing authorized execution permission.

Worker protocol v2 uses scoped batch evidence and fenced checkpoints. Old workers
cannot claim these jobs. Rebuild/restart with:

```bash
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml up -d --build
```

The five-minute lease and two automatic lease recoveries remain bounded within the
same investigation. `REPAIR_BUILD_TIMEOUT_MS` defaults to 3600000 from first claim
(including recovery elapsed time); `REPAIR_CODEX_TIMEOUT_MS` defaults to 1200000 per
model call, capped by the remaining build budget. These are execution limits, not
trigger delays. Missing usage from unaccepted interrupted work remains unknown.
A sleeping laptop cannot renew leases; keep it awake during local testing.

### Live activity logs for debugging

Set `REPAIR_DEBUG=true` in the worker's `.env.repair-worker`, then rebuild and
recreate the worker. The default is `false`; it does not change repair eligibility,
sandbox permissions, prompts, or the model. Watch the output with:

```bash
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml up -d --build repair-worker
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml logs -f repair-worker
```

Debug mode forwards Codex's public JSONL progress/reasoning summaries when emitted,
command start/finish with exit status, changed file paths, tool names, and plan
progress while the process runs. Each line identifies the repair job, stage/group,
and elapsed time. This is emitted activity, not a full internal thought trace.
It never reads reasoning/session transcripts or authentication files. Raw command
output, tool arguments/results, patches, prompts, and final structured report JSON
are omitted. Known credentials, common token/header values, URL credentials/query
strings, and terminal control characters are removed before bounded output.

Detailed activity is capped at 300 events / 128 KB per job across all batches;
individual messages are capped at 1,600 characters. One notice marks truncation.
Lifecycle logs continue after the cap, and log failures cannot fail model execution.
Keep detailed logs within the operator environment: source paths and short model
messages can still contain repository context. Docker's normal log retention applies;
no additional session transcript or downloadable trace is created.

Both debug and normal mode print Codex start/end, measured usage, accepted build
checkpoints, and investigation completion. The worker logs the handoff for publishing;
**draft PR publication start/success/failure appears in backend logs**, because the
backend owns publishing. It does not add polling to the worker. Existing completed
jobs are not replayed or retroactively logged. Set `REPAIR_DEBUG=false` and recreate
the worker to return to concise logs.

### Token usage and estimated cost

New workers capture Codex `turn.completed` token counters for classification and
patch generation. Usage is persisted in the existing result JSON on the job and
its attempt; no database migration is needed. The UI totals attempt snapshots
once, including previous worker retries, and marks incomplete coverage as a
partial estimate. Cached input is a subset of input and is not added to the total
again. Metrics still survive bounded command-log truncation and invalid reports.

The worker reads only session metrics from its dedicated Codex session logs to
identify the model, recover interrupted usage where available, and find the
maximum context size. Tokens and model metadata are retained; raw session
contents and authentication files are not copied into Testsaurus. Lease loss can
prevent final metrics from being persisted; any already submitted classification
usage remains on the attempt.

The displayed USD amount is an **API-equivalent estimate**, not a ChatGPT account
charge. Standard prices were checked on 14 October 2026 for GPT-6 Luna, GPT-5.5, GPT-5.4, and
GPT-5.3-Codex. Documented long-context adjustments apply when recorded context
sizes cross the threshold. Unknown models use explicitly labelled GPT-5.5
reference pricing. Speed-mode premiums, tools, and infrastructure are excluded.
The rate table lives in `frontend/src/lib/repair-usage.ts` and must be updated when
pricing changes. Older jobs with no recoverable token counters do not show a
fabricated dollar amount; queued/running jobs show that usage is being collected.

The repair worker pins `gpt-6-luna` with `model_reasoning_effort="max"` for both
classification and patch generation. The Docker stack pins Codex CLI 0.162.1;
older 0.130.0 workers cannot parse max reasoning. Rebuild the worker image after
updating its version. Historical jobs retain their recorded model and pricing.
GPT-6 Luna API-equivalent estimates exclude cache-write charges, which the CLI
usage counters do not identify separately.


## QA handoff in Repair Lab

The selected repair opens with affected cases, a short finding, validation status,
and the next action. Evidence, technical usage details, and investigation history
are collapsed by default. Links to cases retain the original execution; report
URLs use `repairJob` and `build` so a particular investigation can be shared.
Related jobs show overlapping cases and recorded PRs without asserting equivalent
fixes or supersession.

**Copy agent prompt** prepares a bounded, redacted handoff for a local AI agent.
With a PR it asks for local validation; without one it asks for investigation.
The prompt includes the selected job’s saved scenarios and revisions, not the
current new-investigation selection. Unknown environment and test commands stay
explicitly unknown. Copying does not execute tests or change results.

New worker reports include a short `headline`, `summary`, validated baseline
source references, and an actual `changeSummary`. Rebuild the worker image to
produce these fields for future jobs. The backend accepts older workers without
these optional fields; old reports use case titles and status-based summaries,
with their full original reasoning retained under Evidence and analysis. No
migration, model call, or re-investigation is performed to summarize old jobs.
