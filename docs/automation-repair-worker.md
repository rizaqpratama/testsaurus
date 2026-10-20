# Cursor automation repair worker

The repair worker is an optional Docker Compose service that runs alongside Testsaurus. It is a separate Compose project, has no network attachment to the application/database/object-storage stacks, and calls only the Testsaurus API. It receives a dedicated worker token and a read-only GitHub token. Its Cursor User API key is configured as `CURSOR_API_KEY` in the private `.env.repair-worker` file; browser login is not used by the updated worker. Composer 2.5 (`composer-2.5`) is the default for both classification and patch generation; `REPAIR_CURSOR_MODEL` can select an explicitly available account model. There is no automatic model or provider fallback.

## Current behavior

After opting in on the test run, the UI can create a durable repair job from failed cases in an automated execution. The worker claims the job, fetches the configured base branch (or the failed execution commit when selected) and records the exact checkout SHA, gives Cursor CLI a clean copy of the automation repository and selected failure evidence, and first performs read-only classification. Only a supported automation-defect decision permits a separate code-repair pass. Evidence includes case snapshots, step statuses, redacted errors, up to 30 recent matching scenario results, bounded text attachment contents, and up to six PNG/JPEG/WebP screenshots. Unsupported or unreadable attachments are listed as limitations. Historical results include repository, commit, configuration version, and execution-plan digest so results from different contexts are not mistaken for controlled retries. The candidate process runs as a separate unprivileged user without Git metadata or the worker/GitHub tokens. The worker accepts changes only under `src/` and `tests/`.

New build investigations stop after read-only diagnosis and show **Ready for QA review**. No code changes are prepared in this initial pass. A user with test-run write permission reviews the summary and clicks **Create draft PR** to request fix preparation and publication using the backend’s platform GitHub identity. The worker reassesses the saved findings and blockers and prepares only safe automation fixes. If an eligible patch results, the backend queues its draft PR; otherwise the report explains why no PR was prepared. Existing saved patches can still be published directly. This worker does not reproduce or validate the QA case. QA endpoint/data profiles and exact scenario selection still need provisioning.

Local-agent prompts are available in one collapsed **Continue investigation locally** action after processing, or **Validate locally** after a PR exists. The compact copied snapshot includes the latest displayed findings and blockers; local investigation does not sync back to Testsaurus.

## Provisioning on the VPS

1. Configure `AUTOMATION_REPAIR_WORKER_TOKEN`, `AUTOMATION_REPAIR_WORKER_PROJECT_IDS` (comma-separated project IDs), and `AUTOMATION_REPAIR_WORKER_REPOSITORIES` (comma-separated `owner/repo` pairs, or `*` for workflow repositories within those assigned projects) in the Testsaurus backend environment and restart the backend. Configure `AUTOMATION_REPAIR_GITHUB_TOKEN` in the backend environment for draft PR publishing (see below). Missing assignments prevent queue claims. Generate a unique high-entropy value for this service; it is not a model API key.
2. Create a fine-grained GitHub token covering the QA repositories configured in your workflows, with only **Contents: read-only** permission. The worker cannot reuse credentials saved on the host machine, and private repositories require authentication when cloned from Docker. Do not give the token write or workflow permissions.
3. Copy `.env.repair-worker.example` to `.env.repair-worker` on the VPS. Set the Testsaurus API base URL, the same worker token, and the read-only GitHub token; review the pinned `CURSOR_CLI_VERSION` before building.
4. Build the worker image:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml build repair-worker
   ```

5. Generate a Cursor User API key in the company-funded account and set it in the private `.env.repair-worker` file:

   ```dotenv
   CURSOR_API_KEY=your_cursor_user_api_key
   ```

   Keep the file owner-readable/writable only (`chmod 600 .env.repair-worker`). Put the real key only in this private file; `.env.repair-worker.example` is a committed template with an empty placeholder. Compose passes `CURSOR_API_KEY` to the trusted worker, which supplies a sanitized environment to Cursor; the key is never put in command arguments or prompts. The `.env` file is ignored by Git and Docker build contexts and is not mounted into the candidate sandbox. No browser or model-provider API key is required. An empty, malformed, or rejected key prevents startup; saved browser sessions are not a fallback. No separate secret file or Docker secret mount is needed.
6. Verify the runtime before starting the polling service:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm repair-worker node /app/worker.mjs --check-runtime
   ```

   This checks Git, Cursor API key authentication and Composer model access, allowed writes in a disposable candidate workspace, denied writes outside it, and the absence of worker credentials and effective capabilities in the sandbox. The same preflight runs on every worker startup; failed preflight prevents queue claims.
7. Start the service and watch its logs:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml up -d
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml logs -f repair-worker
   ```

   The worker polls the queue and remains idle when no eligible jobs exist. `restart: unless-stopped` brings it back after a host reboot. The daemon holds an exclusive lock at `/work/.repair-worker.lock` on the persistent work volume. Cursor model/session settings and caches are temporary; browser auth/settings volumes are not mounted. For key rotation, stop the worker after active work finishes, update `CURSOR_API_KEY` in `.env.repair-worker`, preserve mode `600`, rerun preflight, then recreate the service with `up -d`. Rotate expired GitHub tokens in `.env.repair-worker` and recreate the service to apply them.

The worker accepts repositories derived from test-run workflows and execution snapshots. Optionally restrict its capability with a comma-separated `REPAIR_ALLOWED_REPOSITORIES=owner/repo,owner/other-repo` environment value. Leave it empty to accept workflow-derived repositories within the backend’s assigned projects/repositories. The worker-advertised list can narrow the server assignment, never expand it. Latest-branch jobs receive their SHA after checkout; execution-commit jobs require a complete SHA before queueing. It does not mount the Testsaurus repository, database credentials, MinIO credentials, Docker socket, application `.env`, or QA environment credentials. Its Cursor process receives the API key needed to authenticate; use a trusted private repository and restrict access to the worker host.

The image pins Cursor CLI `2026.10.16-e3cb207`, verifies the Linux arm64/x64
archive against `repair-worker/cursor-checksums.txt`, and disables CLI auto-update.
Update the version and reviewed checksums together, rebuild, and rerun preflight
when upgrading. The checksums are recorded from the official release downloads;
this is a repository integrity pin, not a claim of a vendor signature.

The worker encloses the entire Cursor process in `bubblewrap`, covering native
file tools as well as shell commands. Triage mounts the candidate read-only;
repair mounts it writable. Only system runtime files, the candidate, its trusted
read-only project policy, are mounted. Cursor receives its own API key through its environment. Trusted checkouts,
worker and GitHub tokens are absent. Cursor's own shell sandbox remains enabled,
with network-deny policy for shell tools. The outer process needs network access
for Cursor authentication/inference. The Cursor process necessarily has its own API key; use a trusted private
repository and restrict access to the worker host. Worker and clone credentials
remain outside the candidate environment.

Repository `.cursor`, `.claude`, `.agents`, `.codex`, and MCP configuration are
excluded from candidates. Worker policy denies MCP and web-fetch tools and does
not automatically approve servers. The wrapper builds fresh CLI settings and never inherits browser billing-team
selection or account tool configuration. The key determines the account identity. Project permission and sandbox policy files are mounted
read-only at the candidate's `.cursor` directory. CLI-managed model/session settings
and generated sandbox policies are writable only in the call's private `/tmp`. Root `AGENTS.md`/`CLAUDE.md` remain project context.

Compose retains the syscall allowlist needed for unprivileged namespaces;
attribution remains in `repair-worker/THIRD_PARTY.md`. The trusted wrapper retains
only file-preparation/user-switch capabilities; the agent has none. No privileged
mode, SYS_ADMIN, unconfined seccomp, or disabled agent sandbox is used. Host
AppArmor/kernel restrictions must permit this namespace setup. A failed preflight
prevents claims; resolve the host policy instead of removing isolation.

To check isolation without Cursor account access or API calls, run:

```sh
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm repair-worker node /app/worker.mjs --check-isolation
```

Isolation preflight checks direct Node file operations and the real Cursor nested
shell sandbox, requiring a success marker from the probe itself as well as the
CLI exit code. It also denies access to the root wrapper through `/proc`.

The full `--check-runtime` additionally verifies the exact CLI version and
authenticated model availability. The pinned CLI's `status` command checks saved
browser tokens, so it is not an API-key check. The worker instead requires a
successful remote `--list-models` request and an exact configured model match.
Cursor credentials stay in memory for each invocation; no browser credential
cache is read or written. A missing/rejected key or an unavailable model fails startup. Do not use the worker as a billing fallback to a
personal account: check the selected team and allowance during provisioning.

## Local setup

Run the backend with `AUTOMATION_REPAIR_WORKER_TOKEN` and its server-side project/repository assignments set. For project 1, use `AUTOMATION_REPAIR_WORKER_PROJECT_IDS=1` and `AUTOMATION_REPAIR_WORKER_REPOSITORIES=*`. Copy the example environment file, set `TESTSAURUS_REPAIR_API_URL=http://host.docker.internal:3001/api/v1`, set a fine-grained GitHub token covering the configured QA repositories with **Contents: read-only**, and review the pinned Cursor CLI version. Set `CURSOR_API_KEY` in the private worker environment file and pass runtime preflight before queuing a job. Credentials saved on the host are not passed into the isolated worker container.

Without a running worker, jobs remain queued. A missing Cursor session or failed sandbox preflight prevents worker startup and is reported in its logs. A failed GitHub clone is reported on the claimed job. The current worker does not consume LLM provider API keys or use Testsaurus' model-card system.

## Configuration in Testsaurus

Open **Project Settings → Repair agent** (`/projects/<id>/settings/repair-agent`). Project members with test-run write permission can configure:

- An optional base-branch override. Leave it blank to inherit each execution’s workflow branch. Previously saved explicit overrides are preserved.
- **Latest base branch** (default): fetch current code and pin its actual SHA. Older failures can already be fixed; the agent should avoid unnecessary changes.
- **Failed execution commit**: repair the original revision. The execution must record a full SHA or link to an accessible Actions run.

Draft PR creation requires an explicit user request for a completed eligible fix. There is no project PAT input; the page shows whether the platform publishing credential is configured. This status checks local configuration only; repository permissions are checked when publishing.

### Platform publishing identity

Set `AUTOMATION_REPAIR_GITHUB_TOKEN` in the **backend** environment (`backend/.env` for local development, root `.env` for Docker Compose). For now this is the operator’s GitHub token covering the workflow repositories, with **Contents: read/write** and **Pull requests: read/write**. Complete any organization approval and restart/recreate the backend after changing it. The token is never returned by the settings API, stored per project, or sent to the Docker worker or Cursor. The worker’s separate read-only cloning token stays in its own environment.

Credential resolution is isolated in `AutomationRepairPublishingCredentials.tokenForRepository(repository)`. A future GitHub App can replace this implementation with repository installation-token resolution; App authentication is not implemented yet. There is no fallback to user integration credentials.

For the first deployment from `dev`, run the registered database migrations before starting repair workers. `CreateAutomationRepairJobs1791700000000` creates the complete repair schema, with publication off and per-run repair opt-in disabled by default. It adds report readiness to existing completed/failed executions that already have ingested reports and preserves the test evidence. Project publishing tokens and automatic-publication settings are never created. Configure the backend token before requesting PRs. Other integrations still use `INTEGRATION_TOKENS_MASTER_KEY`; this change does not remove that configuration.

The repair feature has not shipped, so its intermediate migrations were consolidated into that original migration identity. **Deployment prerequisite:** start from `dev` with no repair migrations applied, or use a local database that completed the entire experimental sequence through `RequireManualRepairPublication1791920000000`. A fully migrated local database skips this migration during normal startup; its rows, extra legacy objects, and migration ledger are not rewritten. Such databases must not use the consolidated migration sources to roll back their old sequence. Use the original sources for rollback, or reset a disposable local database after preserving anything needed. A database with only part of the old sequence applied needs separate reconciliation before using this version; migration-name matching does not detect that incomplete schema. Do not remove ledger rows and rerun schema creation against existing repair tables. Fresh deployment and rollback are tested in isolated schemas.

The page reports worker online status from queue polling and job heartbeats. Closing the page does not stop processing. The application does not start Docker or perform Cursor account sign-in: provision the independent service once using the commands above.

The backend checks the proposed text patch against the pinned Git tree and publishes only files under `src/` or `tests/`. It creates `testsaurus/repair-<job-id>` and a draft PR targeting the job's saved base branch. It never force-updates an existing branch. Publication failures retain the patch; use **Retry draft PR** in Repair Lab after the administrator fixes platform configuration or permissions. No new AI investigation is needed. Retries reuse the saved commit, branch, and PR where present.

Completed diagnosis reports are ready for QA review. **Create draft PR** requires test-run write permission, a complete summary, an enabled repair agent, and configured publishing. The scoped endpoint records QA's request and queues one fix-preparation pass while preserving the reviewed findings and token measurements. Repeated clicks do not create additional passes. An eligible prepared patch atomically becomes `patch_ready` with publication `pending`; it can only be published with the explicit request marker. A blocked preparation records `needs_human` and its blocker, with no PR. Existing saved patches still support direct publication; publisher failures retain **Retry draft PR** without another model call.

The publisher requires the explicit request marker when claiming or resuming work. Public job and attempt responses do not include patch diffs. Draft descriptions disclose that QA validation has not run. The publisher runs in the backend on a five-second interval to process user requests; the Cursor agent remains in its separate Docker service.

### Repository selection

Repository configuration stays in **Plans and Workflows** and each test run's selected workflow. Repair settings show those repositories together with repositories recorded by earlier executions. There is no second repository field to keep in sync.

A repair job snapshots the failed execution's owner/repository and branch. Later workflow edits never redirect that job to another repository. In latest-branch mode only, an execution without repository metadata can use the test run's configured workflow and the project's GitHub owner. Commit-based mode requires recorded repository provenance to avoid applying a historical SHA to a newly configured repository. The publisher always uses the repository and branch saved on the job.

Publishing uses the backend’s platform GitHub credential, without a fallback to personal integration credentials. It must cover every workflow repository that needs draft PRs; repository access is checked during publication. The worker's separate read token must likewise cover repositories it clones. A classic `repo` token includes write access and cannot replace a fine-grained read-only token with equivalent least privilege.

### Opt in per test run

Repair is **off by default** for new and existing test runs. While creating an automated run, check **Enable repair agent** in Run details. For an existing run, open **Settings → Edit settings**, choose **Enable repair agent**, and save. Manual runs cannot opt in.

Platform publishing configuration and project base-branch overrides do not enable any test run. Enable or disable repairs only on the individual test run. Once a run is enabled, use **Queue repair** for its selected failed cases; opting in itself does not dispatch a job.

Turning a run off prevents new queue requests and worker claims, pauses queued jobs and draft PR publication, and stops an active Cursor repair on its next heartbeat. Completed patches and published PR links remain in the history. Re-enabling permits paused queued jobs and pending publication to resume. The API persists this choice as `repairAgentEnabled` on the test run; omitted creation values default to false, and omitted update values preserve the stored choice.

An active investigation stopped by opting out becomes cancelled and cannot resume after re-enabling. Its saved findings remain available for review and local investigation; a fresh investigation needs a new build.

### One investigation per build

Repair Lab has one report per execution. **Investigate this build** automatically
includes every failed/error leaf case, including outline examples; there is no
case picker. Completed results and the final reports/evidence upload are required.
Repeated manual or automatic requests return the same investigation, even if the
branch/settings changed. A new execution can be investigated again, including
when its SHA is unchanged. The old investigation-retry endpoint returns a conflict.

Builds above 20 failures use internal groups of at most 20. The worker diagnoses
each case independently against the same pinned source, then prepares eligible
automation changes sequentially in one workspace after QA requests a draft PR. Environment/application/data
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

Code repair requires a high-confidence automation defect with cited evidence and no suspected intermittent failure. The backend enforces that decision for edit phases, patch completion, and PR publication. The worker uses a separate read-only candidate mount for triage, verifies that repository files were unchanged, persists the decision, and only then enters the existing workspace-write repair stage. A repair report that contradicts the automation diagnosis is sent for human review without accepting a patch. Accepted patches and PRs remain unvalidated; this change does not provision QA reproduction.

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
(including recovery elapsed time); `REPAIR_AGENT_TIMEOUT_MS` defaults to 1200000 per
model call, capped by the remaining build budget. These are execution limits, not
trigger delays. Missing usage from unaccepted interrupted work remains unknown.
A sleeping laptop cannot renew leases; keep it awake during local testing.

### Debug diagnostics in worker logs

Set `REPAIR_DEBUG=true` in `.env.repair-worker`, then rebuild and recreate the
worker when no repair is running. The default is `false`. This setting does not
change prompts, model selection, repair eligibility or sandbox permissions.

```bash
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml up -d --build repair-worker
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml logs -f repair-worker
```

Debug diagnostics are written only to worker stdout. There is no Repair Lab trace
viewer, trace endpoint, or new database trace storage. Find one job with its
`[repair <id>][trace]` prefix, for example:

```bash
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml logs -f repair-worker | rg --line-buffered '\[repair 21\]'
```

Each trace line contains one JSON object with timestamp, attempt number, call
number, phase (`triage`/`repair`) and group where applicable. Events include:

- `start`: requested model.
- `evidence_summary` / `evidence`: selected attachment IDs, case item IDs, names
  and MIME types; no image bytes.
- `prompt`: redacted preview of the actual assembled input, including schema and
  image references when within the limit. `part` and `parts` identify ordered
  chunks; `truncated` identifies a shortened preview. Newlines are JSON-escaped
  so case evidence cannot forge a log line.
- `tool`: live tool name, start/completion status and elapsed time. No arguments,
  tool results or raw command output.
- `model`: confirmed model when supplied by Cursor.
- `complete`: exit status, outcome, requested/confirmed model, elapsed time and
  omitted tool count.
- `explanation`: allowlisted final diagnostic fields from the structured model
  output, also chunked. This precedes subsequent worker/backend checks; the saved
  case outcome remains authoritative. Intermediate messages and private model
  reasoning are not captured.
- `limit`: an explicit notice when capture reaches its call or byte budget.

Capture is limited to six calls per attempt, 60 tool events per call, 16,000 prompt
characters, 6,000 explanation characters and 20 evidence references per call.
Text is split into chunks of at most 1,200 characters. Trace detail has a 128KB
per-attempt byte budget; small completion records and one limit notice continue
when the budget is exhausted. Normal lifecycle logs remain available with debug
off, including Cursor start/end, usage availability and accepted checkpoints.
Logging failures cannot reject a repair or trigger another model call.

Known worker credentials, common token/header/password formats, JWTs, URL
credentials/query strings/fragments and image data URLs are redacted before
truncation. Raw tool arguments/results, diffs and shell output are not captured.
Redaction is best effort; keep repository/evidence context in operator logs.
Docker's configured retention governs availability; container recreation discards
local history unless collected externally. Existing completed jobs cannot be
retroactively logged. Previously stored trace metadata remains hidden from normal
API responses and is not deleted by this change.

**Draft PR publication start/success/failure appears in backend logs**, because
the backend owns publishing. Set `REPAIR_DEBUG=false` and recreate the idle worker
to return to concise lifecycle logs. Cursor session/cache data remains ephemeral;
no private session transcript is read.

### Structured reports, token usage, and cost

Cursor runs in headless `stream-json` mode. The trusted wrapper accepts only one
successful terminal result. Because the pinned CLI includes progress commentary
in that result, the wrapper uses the last complete assistant message only when
it is also the terminal result's suffix and follows the last tool call. It parses
that text (or a terminal containing only JSON) as one JSON object, validates the
full supplied JSON Schema using pinned Ajv, then applies existing semantic and
per-case coverage checks. Intermediate assistant/tool messages cannot authorize a
report. Malformed, duplicate, incomplete, oversized, or failed output cannot
authorize a patch. Report/schema rules and backend edit/publication gates retain
their existing meaning. Prepared screenshots are referenced by local paths in the
prompt; the agent must disclose unreadable evidence.

The pinned CLI emits optional usage counters on its unique successful terminal
result (`inputTokens`, `outputTokens`, `cacheReadTokens`,
`cacheWriteTokens`). Its `inputTokens` field is fresh input: the CLI derives it
from upstream total input by subtracting cache reads and writes, then sums
later continuation turns before emitting the result. The worker normalizes this
into the Testsaurus inclusive contract: `inputTokens = freshInput +
cacheRead + cacheWrite`, `cachedInputTokens = cacheRead`, `outputTokens` as
reported, and cache-write tokens retained separately. Counters that are
missing, invalid, duplicated, conflicting, or truncated keep phase usage
unknown; unknown counters never become fabricated zero usage, and private
session transcripts or account billing data are not scraped. Usage failures
never weaken or bypass report validation or repair eligibility.

Recorded Cursor usage carries accounting metadata
(`source: cursor_terminal`, `coverage: partial`) because the public contract
does not establish billing coverage for every retry or subagent. The UI labels
these estimates as CLI-reported usage, marks them partial, and prices only
verified exact Composer 2.5 identifiers (fresh input $0.50, cache read $0.20,
output $2.50 per million tokens, checked 19 October 2026). Composer Fast and
any other unverified model stay unpriced. Nonzero cache-write tokens have no
established Composer rate and make a row explicitly unpriced instead of
inheriting a convenient rate. Cursor calls never inherit other agents'
published rates, and aggregated batches with differing models stay unpriced.
Historical coding-agent token and API-equivalent estimates remain readable;
mixed attempts retain known historical cost and mark coverage partial.
Subscription billing and funded allowances are managed by the company account,
outside these reference estimates.

Runtime metadata records `agentProvider=cursor`, the pinned `cursorVersion`, and
`requestedModel`. The default is Composer 2.5, without a Codex-specific reasoning
override. The selected model must appear in the authenticated account's model
list; no paid-model fallback occurs. An actual resolved model is not inferred from
the requested ID. New metadata is additive; old `codexVersion` records remain.

`REPAIR_AGENT_TIMEOUT_MS` replaces `REPAIR_CODEX_TIMEOUT_MS` with the same default
1,200,000 ms. The old environment name is accepted during transition when the new
name is unset. `REPAIR_BUILD_TIMEOUT_MS` and lease/recovery policy are unchanged.

### Cutover and rollback

Deploy backend metadata validation and compatible UI before the Cursor worker.
Keep auto-queue and per-run opt-ins at their existing values. Drain the old worker,
then stop it before starting the replacement. Never run two repair daemons
concurrently during the transition. Preserve
the old worker image/configuration and original `repair_codex_auth` volume. Do not
run `docker compose down -v` as part of cutover.

Configure the Cursor API key, run both preflights, and smoke-test a new disposable execution
before enabling normal polling. Check findings, source SHA, checkpoints, allowed
patch paths, and explicit user-requested backend draft PR publication. Completed builds cannot
be reinvestigated for testing. To roll back, stop Cursor completely, restore the
previous worker image/Compose configuration and Codex volume, and allow existing
lease recovery to resume accepted checkpoints. Keep the manual-publication backend/UI and request gate;
do not reset database state, reopen completed jobs, or delete published PRs.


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

### Transition from a browser-authenticated Cursor worker

Fill `CURSOR_API_KEY` in `.env.repair-worker`, finish any active repair, and stop the existing worker before
recreating it with the new Compose definition. Preserve old `repair_cursor_auth`
and `repair_cursor_settings` volumes, but do not attach them to the API-key
worker. The old browser-authenticated image may remain running during key
provisioning; rebuilding the new image alone does not switch the existing
container. Confirm the runtime log says **Cursor API key authentication is
configured** after cutover.
