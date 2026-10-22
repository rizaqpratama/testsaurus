# OpenCode automation repair worker

## Bounded investigation and evidence reuse

New builds carry `optimizationVersion: 1`. Workers advertise
`repairOptimizationVersion: 1`; older workers cannot claim these builds. Historical
builds without this marker keep sequential triage and full Draft PR reassessment.

Each batch freezes a redacted evidence bundle in object storage. Its checksum,
baseline SHA, selection/prompt contract version and case/context fingerprint are
stored in the build checkpoint. Uploads happen before a lease-fenced transaction
publishes the pointer. Retries and worker recovery read the same verified bytes.
An uncertain transaction response never deletes an object that may be referenced.
Unreferenced uploads can be collected by an operator's storage lifecycle policy;
snapshot objects referenced by retained repair jobs must remain available.

Text loading reserves a budget for every represented case and attachment. Prompts
contain short excerpts and identities; full loaded redacted text, case snapshots
and history remain in read-only `.repair-context` files. Screenshots remain in
the separately masked `.repair-evidence` directory. Repository guidance remains
untrusted, and no evidence excerpt implies that omitted bytes were inspected.

Draft PR requests preserve the original findings and usage. With a matching
snapshot/baseline/contract, non-repair findings are reused with origin metadata.
Every previously repair-eligible case receives fresh read-only revalidation with
the full original finding. A changed or missing fingerprint requires reassessment;
corrupt/unavailable saved evidence fails closed. Reused findings do not copy usage
into the new attempt. Contradictions can withdraw permission to prepare a patch.

`REPAIR_TRIAGE_CONCURRENCY` is 1 or 2 (default 2). Each active batch has a separate
candidate, policy, evidence directory, fallback selection and retry checkpoint.
Results checkpoint immediately and may finish out of order. Exact checkpoint
replays are idempotent; conflicting replays and stale leases are rejected. On a
failure, already-running sibling batches are awaited so their successful results
can persist. Unfinished batches resume; accepted ones do not rerun. Patch
preparation remains sequential against the cumulative checksum-verified patch.
The stage's original time budget continues across automatic recovery.

Provider admission limits remain pool-wide; the example allows two DeepSeek and
two OpenCode requests concurrently. Setting a provider limit to 1 serializes its
requests even when two triage batches are ready. `REPAIR_TRIAGE_MAX_STEPS` defaults
to 32 and `REPAIR_PATCH_MAX_STEPS` to 48. Managed tools allow at most 120 calls per
session and bound textual output to 8,000 characters with an explicit omission
notice. Custom providers reserve a tool-free request for the final JSON report.
Unknown evidence must produce conservative per-case findings, never invented
certainty or omitted cases. The 20-case total and five-case batch size remain.

`REPAIR_DEEPSEEK_REASONING_EFFORT` is explicit (`low`, `high`, or `max`, default
`high`). Compare decision quality on frozen evidence before changing this default.

Usage is inclusive of cached input and reasoning output. Native OpenCode counters
are normalized from their separate uncached/cache and text/reasoning fields.
Request IDs deduplicate custom-provider measurements; execution IDs deduplicate
execution aggregation. Optional reasoning/text/request breakdowns remain unknown
when not measured. Per-execution numeric diagnostics persist request/tool counts,
prompt characters, provider-capacity wait and elapsed time without arguments,
tool outputs or credentials. Trace metrics and completion survive detail limits.
Job totals include initial review and fix preparation; attempt totals include only
that attempt. Coverage stays partial, including for interrupted streams.

The candidate image includes `node /app/opencode-offline-smoke.mjs`, an account-free
integration fixture for the pinned CLI, real read tool, managed output-budget
plugin, provider-stream accounting and final structured response. Run it in the
same disposable hardened container as the isolation probe with network disabled.
It does not claim real-model decision quality or a measured speedup on repair 10.

The repair worker runs OpenCode as its sole agent harness. OpenCode executes the
file, search, edit and shell tools for every provider. The supplied environment
template selects OpenCode free DeepSeek → direct DeepSeek → Gemini for both text
and screenshot evidence with `REPAIR_PRIMARY_PROVIDER=opencode`.
`REPAIR_PRIMARY_PROVIDER=deepseek` selects direct DeepSeek → free DeepSeek → Gemini.
The compatibility default when the setting is absent remains Cursor
`composer-2.5`, with optional DeepSeek screenshot routing and Gemini fallback.
The image does not install or invoke Cursor CLI or a
separate Cursor SDK agent. Provider selection and patch acceptance belong to the
trusted Testsaurus wrapper.

The service is a separate Compose project without attachment to the application's
private networks. It calls the Testsaurus API, reads configured GitHub repositories,
and authenticates to the selected model service. The backend remains the sole
publisher. API keys live in the private `.env.repair-worker` file.

## DeepSeek primary for screenshots

In Cursor compatibility mode (`REPAIR_PRIMARY_PROVIDER=cursor`), add a screenshot primary with these values in the private worker env file:

```dotenv
REPAIR_DEEPSEEK_ENABLED=true
DEEPSEEK_API_KEY=your_deepseek_api_key
REPAIR_DEEPSEEK_CONCURRENCY=1
```

The official API ID is `deepseek-flash`, currently serving V4.1 Flash. The
adapter is pinned to `https://api.deepseek.com`; custom API endpoints and legacy
model aliases are not accepted. See the official [vision guide](https://api-docs.deepseek.com/guides/vision/)
and [release announcement](https://www.deepseek.com/en/news/deepseek-v4-1-flash/).
The SDK is pinned to `@ai-sdk/deepseek` 2.0.76, which implements the v3 language
model interface used by the pinned OpenCode harness, including image content,
thinking/tool history, and usage counters.

Routing happens before the agent starts: tasks with loaded screenshot evidence
use DeepSeek; text-only tasks use Cursor. Both read-only diagnosis and
QA-requested fix preparation receive their scoped screenshots. If DeepSeek is
disabled, the existing Cursor path remains, with an explicit limitation when
Cursor cannot inspect images. Enabling DeepSeek requires its key; a missing key
never silently disables the route.

Both primaries use the same OpenCode harness, report schemas, sandbox, patch
acceptance rules and bounded Gemini fallback policy. DeepSeek quota failures
(including HTTP 402 insufficient balance), rate limits and transient failures
can authorize fallback. Invalid credentials, invalid output, disallowed edits
and cancellation cannot. Before a retry or fallback, the candidate workspace
is restored to its pre-call checkpoint. Availability fallback remains sticky
per phase and survives worker recovery. Provider concurrency and cooldowns are
coordinated across the pool independently for Cursor, DeepSeek and Google.

Deploy the updated backend before enabling DeepSeek. Its worker capabilities
must advertise `deepseek`, and its DTOs must accept `imagePrimaryModel` and
DeepSeek execution records. The worker fails readiness against an older backend.
Rebuild the worker image, run isolation/runtime checks below, then restart it.
No database migration is required: provider records live in existing JSON fields.
The UI labels DeepSeek executions and shows observed token usage; cost remains
unavailable until verified DeepSeek rates are configured.

The disposable provider smoke can exercise real image reading and tools without
claiming an application job. It makes paid model calls; supply the private env
file and the same hardening used for existing provider smokes:

```sh
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm \
  -e REPAIR_SMOKE_IMAGE=true repair-worker node /app/opencode-smoke.mjs deepseek deepseek-flash
```

## Current behavior


After opting in on the test run, the UI can create a durable repair job from failed cases in an automated execution. The worker claims the job, fetches the configured base branch (or the failed execution commit when selected) and records the exact checkout SHA, gives OpenCode a clean copy of the automation repository and selected failure evidence, and first performs read-only classification. Only a supported automation-defect decision permits a separate code-repair pass. Evidence includes case snapshots, step statuses, redacted errors, up to 30 recent matching scenario results, bounded text attachment contents, and up to six PNG/JPEG/WebP screenshots. Unsupported or unreadable attachments are listed as limitations. Historical results include repository, commit, configuration version, and execution-plan digest so results from different contexts are not mistaken for controlled retries. The candidate process runs as a separate unprivileged user without Git metadata or the worker/GitHub tokens. The worker accepts changes only under `src/` and `tests/`.

New build investigations stop after read-only diagnosis and show **Ready for QA review**. No code changes are prepared in this initial pass. A user with test-run write permission reviews the summary and clicks **Create draft PR** to request fix preparation and publication using the backend’s platform GitHub identity. The worker reassesses the saved findings and blockers and prepares only safe automation fixes. If an eligible patch results, the backend queues its draft PR; otherwise the report explains why no PR was prepared. Existing saved patches can still be published directly. This worker does not reproduce or validate the QA case. QA endpoint/data profiles and exact scenario selection still need provisioning.

Local-agent prompts are available in one collapsed **Continue investigation locally** action after processing, or **Validate locally** after a PR exists. The compact copied snapshot includes the latest displayed findings and blockers; local investigation does not sync back to Testsaurus.

## Provisioning on the VPS

### Continuous investigations and worker slots

Investigations are event-driven: when an opted-in automated execution finishes
and its final evidence is ready, the backend can enqueue its investigation. This
works for CI, manual and scheduled regressions throughout the day. The backend
flag `AUTOMATION_REPAIR_AUTO_QUEUE_ENABLED=true` enables this trigger; the run's
repair opt-in and server-side worker project/repository assignments still apply.
Manual investigations remain available while automatic triggering is off.

The image starts a supervised pool of two independent worker processes by
default. Set `REPAIR_WORKER_CONCURRENCY` between 1 and 16 to change active slots;
it does not limit the number of runs in the durable PostgreSQL queue. Each slot
has a unique worker ID and `/work/slot-N` workspace, its own process runner, lease,
provider sessions and cancellation boundary. Claims use `FOR UPDATE SKIP LOCKED`
with a one-row limit. Shutdown drains signals to all slots with a 30-second
container grace period. An unexpected slot exit restarts with bounded backoff;
existing lease recovery determines whether its job can resume.

`REPAIR_CURSOR_CONCURRENCY` defaults to the slot count;
`REPAIR_GEMINI_CONCURRENCY` defaults to 1. Both must be within the slot count.
The trusted supervisor coordinates admission over IPC. An observed quota/rate
failure starts a shared provider cooldown (`REPAIR_PROVIDER_COOLDOWN_MS`, default
60000), preventing other slots from repeatedly calling that unavailable route.
Existing typed fallback rules still decide whether Google can continue a phase.
These controls apply within one pool. Multiple deployments sharing an API key
would need shared admission across deployments. Use the slot setting rather
than Compose replicas sharing the same work volume: its pool lock intentionally
prevents a second supervisor. Increase container memory/CPU alongside capacity
based on measurements; this Compose profile retains its existing resource cap.

The project Test Runs page links to **Investigations**. Its live view shows the
latest execution per currently opted-in run in the last 24 hours, also retaining
older unfinished executions. The **09:00 WIB snapshot** uses the 24-hour window
ending at 09:00 Asia/Jakarta on the selected date. Saved execution/attempt times
prevent post-cutoff completions from appearing ready at the cutoff. New completed
attempts retain coverage counts; unavailable historical coverage is identified.
Report links open current reports. This is a read-only review view, not a cron
trigger or processing deadline. No execution received is neutral and does not
infer lateness or require a configured team schedule.

1. Deploy the compatible backend and UI first. The backend must expose the
   worker-token-guarded `POST /automation-repairs/worker/capabilities` and
   `/jobs/:jobId/executions` routes. The worker refuses to claim jobs when its
   execution accounting capability is absent.
2. Keep the backend's worker token, assigned projects/repositories and platform
   GitHub publishing identity configured as before. Give the worker a separate
   fine-grained GitHub token with **Contents: read-only**.
3. Copy the env template for a new deployment, or update the existing private
   env file in place. Set the API URL, worker token, GitHub read token and:

   ```dotenv
   CURSOR_API_KEY=your_cursor_user_api_key
   REPAIR_CURSOR_MODEL=composer-2.5
   REPAIR_GEMINI_FALLBACK_ENABLED=true
   GEMINI_API_KEY=your_google_api_key
   REPAIR_GEMINI_MODEL=gemini-2.5-flash-lite
   REPAIR_FALLBACK_MIN_REMAINING_MS=60000
   ```

   Gemini defaults to `gemini-2.5-flash-lite`, the lowest-cost compatible stable model
   verified on 20 October 2026. Override it with an exact verified model id if needed.
   A missing Google key or inaccessible configured model fails
   readiness when fallback is enabled. Setting the flag to `false` explicitly
   permits a primary-only deployment; missing credentials never disable fallback
   silently. Both keys must belong to the intended funded accounts. No browser
   session, host auth volume or Testsaurus model-card key is inherited.
4. Keep `.env.repair-worker` mode `600`. It is ignored by Git/Docker build contexts
   and is not mounted into the agent sandbox. Build the pinned runtime:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml build repair-worker
   ```

5. Run both readiness checks before starting polling:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm repair-worker node /app/worker.mjs --check-isolation
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm repair-worker node /app/worker.mjs --check-runtime
   ```

   Isolation is account-free. Runtime checks verify pinned OpenCode, source/tool
   isolation, live configured model access, and backend compatibility. Invalid
   credentials/models stop startup. If the primary is transiently unavailable,
   at least one configured route must still be usable before claims begin.
6. Drain and stop the previous daemon, then start one replacement:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml up -d
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml logs -f repair-worker
   ```

   The worker retains its exclusive `/work/.repair-worker.lock`, lease renewal,
   persistent accepted checkpoints and restart policy. Rotate credentials only
   after active work finishes, then rerun readiness and recreate the service.

The image pins OpenCode `1.19.3`, the community Cursor protocol provider `0.8.3`,
Google AI SDK `3.0.73`, and dependencies in `repair-worker/package-lock.json`.
Package lifecycle scripts, runtime dependency installation and auto-updates are
not part of provisioning. Provider/config dependencies are installed at build
and reused from the immutable image.

The whole OpenCode process runs as UID 10001 inside Bubblewrap. Diagnosis source
is mounted read-only; preparation receives a writable candidate and later passes
existing allowed-diff checks. Managed config and binaries remain read-only;
sessions and caches use per-invocation `/tmp`. Agent commands run through a nested
network-isolated shell using util-linux `unshare`, with provider auth removed and
zero effective capabilities. Repeated/concurrent shell probes run at startup. OpenCode's
model process retains the network/auth it needs; this does not claim to isolate
the active model credential from every process in the agent namespace.

When DeepSeek image routing is disabled, Composer stays primary even when its
catalog reports no image support. Its invocations
hide the screenshot directory behind an empty read-only mount, accept text input
only, and save an explicit screenshot limitation in every finding. The original
images remain available to Gemini if an availability failure triggers fallback;
image support alone never changes the provider in this legacy routing mode.

The worker suppresses repository OpenCode config, plugins, MCP, `.env` autoload,
external skills, LSP/formatters and hidden model tasks. No Docker socket, app env,
QA credentials or private host settings are mounted. Keep the existing seccomp
profile and limited wrapper capabilities; do not weaken a failed preflight.

## Provider fallback policy

Select Composer for text-only work, or DeepSeek for loaded screenshots when its
image route is enabled. Recognized quota exhaustion switches the selected primary
to Gemini; transient provider/network failures get one short primary
retry before switching. A rate limit honors Retry-After up to 15 seconds when
budget permits; longer waits switch immediately. Each logical batch call has at
most two primary invocations and one Gemini invocation under one absolute
call/build deadline. The worker reserves 60 seconds for fallback by default, plus bounded kill/recording
overhead. A known primary time-slice expiry may use that reserve; total deadline
expiration never starts another model.
Gemini stays selected for remaining groups in that phase, including lease
recovery. A new phase selects its primary again according to the available evidence.

Invalid keys/models, malformed reports, context errors, unsafe changes, lease
loss, opt-out, shutdown and total deadline expiration do not authorize fallback.
Unknown process failures do not become speculative availability errors. If Gemini
fails, the call stops without switching back or selecting another provider.

Triage display text has one bounded formatting exception: if the only schema
violations are a headline over 100 characters or summary over 240 characters,
the wrapper shortens that display text with an ellipsis and appends its full
original wording to the same finding's reasoning. It then revalidates the full
schema and domain rules, including exact case coverage. This also applies to
the read-only reassessment inside QA-requested fix preparation. If preserving
the wording would exceed the reasoning budget, the report is still rejected.
Classifications, recommendations, confidence, baseline state and evidence are
never rewritten. Other schema failures and credentials remain rejected, and
this normalization never triggers a model retry or provider fallback. Debug logs
record only the normalized field paths and lengths for this event.

An explicit `POST /test-runs/:runId/automation-repairs/:jobId/retry` can requeue
a failed structured report with no accepted work in its current pass. For
QA-requested preparation, it preserves the complete original review and pinned
source, renews the draft-PR request, and starts a new attempt under the same job.
Accepted current-pass findings, outcomes, patches, or publication work prevent
this retry. Repair opt-in, worker assignments, publishing configuration and the
route's test-run write permission still apply. Earlier attempts remain intact.

Before a retry/switch the worker reaps the prior process tree, discards partial
edits and untracked files, restores a private pre-call snapshot including accepted
earlier fixes and prepared evidence, and starts a fresh OpenCode session.
Provider failure records and measured usage are retained even if the next call
fails. No failed transcript or unvalidated finding is handed to Gemini.

## Local setup

Run a compatible backend with its worker assignment/token configured. Set
`TESTSAURUS_REPAIR_API_URL=http://host.docker.internal:3001/api/v1` for a local
backend, configure both provider routes, and pass readiness before polling.
Without a worker, jobs remain queued. Readiness never claims an investigation.
This worker's provider credentials remain separate from backend model cards.

An explicit paid compatibility smoke uses only a disposable fixture and never
claims a real job:

```sh
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm repair-worker node /app/opencode-smoke.mjs cursor composer-2.5
# Replace the final argument with the verified Google model id.
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm repair-worker node /app/opencode-smoke.mjs google your_verified_model_id
```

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

Completed diagnosis reports are ready for QA review. **Create draft PR** requires test-run write permission, a complete summary with at least one finding that passes the automation-fix eligibility gate, an enabled repair agent, and configured publishing. Completed reviews with zero eligible fixes show **Investigation complete**, retain findings/evidence, and offer no draft-PR action; the backend rejects direct preparation requests without changing the review. The scoped endpoint records QA's request and queues one fix-preparation pass while preserving the reviewed findings and token measurements. Repeated clicks do not create additional passes. An eligible prepared patch atomically becomes `patch_ready` with publication `pending`; it can only be published with the explicit request marker. A blocked preparation records `needs_human` and its blocker, with no PR. Existing saved patches still support direct publication; publisher failures retain **Retry draft PR** without another model call.

The publisher requires the explicit request marker when claiming or resuming work. Public job and attempt responses do not include patch diffs. Draft descriptions disclose that QA validation has not run. The publisher runs in the backend on a five-second interval to process user requests; the OpenCode agent remains in its separate Docker service.

### Repository selection

Repository configuration stays in **Plans and Workflows** and each test run's selected workflow. Repair settings show those repositories together with repositories recorded by earlier executions. There is no second repository field to keep in sync.

A repair job snapshots the failed execution's owner/repository and branch. Later workflow edits never redirect that job to another repository. In latest-branch mode only, an execution without repository metadata can use the test run's configured workflow and the project's GitHub owner. Commit-based mode requires recorded repository provenance to avoid applying a historical SHA to a newly configured repository. The publisher always uses the repository and branch saved on the job.

Publishing uses the backend’s platform GitHub credential, without a fallback to personal integration credentials. It must cover every workflow repository that needs draft PRs; repository access is checked during publication. The worker's separate read token must likewise cover repositories it clones. A classic `repo` token includes write access and cannot replace a fine-grained read-only token with equivalent least privilege.

### Opt in per test run

Repair is **off by default** for new and existing test runs. While creating an automated run, check **Enable repair agent** in Run details. For an existing run, open **Settings → Edit settings**, choose **Enable repair agent**, and save. Manual runs cannot opt in.

Platform publishing configuration and project base-branch overrides do not enable any test run. Enable or disable repairs only on the individual test run. Once a run is enabled, use **Queue repair** for its selected failed cases; opting in itself does not dispatch a job.

Turning a run off prevents new queue requests and worker claims, pauses queued jobs and draft PR publication, and stops an active OpenCode repair on its next heartbeat. Completed patches and published PR links remain in the history. Re-enabling permits paused queued jobs and pending publication to resume. The API persists this choice as `repairAgentEnabled` on the test run; omitted creation values default to false, and omitted update values preserve the stored choice.

An active investigation stopped by opting out becomes cancelled and cannot resume after re-enabling. Its saved findings remain available for review and local investigation; a fresh investigation needs a new build.

### One investigation per build

Repair Lab has one report per execution. **Investigate this build** selects up to
20 failed/error leaf cases, including outline examples, in stable saved item
order. There is no case picker. Remaining failures are retained in the report
and explicitly marked **Not investigated—case limit reached**. They never create
an automatic second batch or another investigation for that execution. Completed
results and the final reports/evidence upload are required.
Repeated manual or automatic requests return the same investigation, even if the
branch/settings changed. A new execution can be investigated again, including
when its SHA is unchanged. The investigation-retry endpoint permits an explicit
retry of a failed OpenCode report only when no findings, outcomes, patch or
publication request were accepted. It retains attempt history and the selected
cases. Completed/partially accepted investigations and other failures still
return a conflict; there is no automatic report retry.

The 20-case limit applies to the total selected cases, rather than a batch size.
The worker diagnoses each selected case independently against the same pinned source, then prepares eligible
automation changes sequentially in one workspace after QA requests a draft PR. Environment/application/data
findings do not authorize edits. Accepted checkpoints retain case findings,
cumulative patch checksum, progress, and per-attempt usage. Lease recovery resumes
pending work without repeating completed batches or counting accepted tokens twice.
These internal groups never become separate report cards or PRs.

There is at most one combined draft PR for accepted automation changes. Every
selected case has its own finding/preparation outcome; excluded cases and unresolved cases stay explicit. A failed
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
- `model`: confirmed model only when independently supplied by the provider.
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
off, including OpenCode start/end, usage availability and accepted checkpoints.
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
to return to concise lifecycle logs. OpenCode session/cache data remains ephemeral;
no private session transcript is read.

### Structured reports, token usage, and cost

OpenCode runs headlessly with JSON events. The wrapper accepts JSON text only
from the final completed `stop` step (optionally wrapped in one complete JSON
Markdown fence), validates the exact schema with Ajv, then
applies existing domain and case-coverage checks. Tool/intermediate output,
malformed, duplicate, truncated or failed streams cannot authorize a patch.
Screenshots remain local evidence files; unreadable evidence must be disclosed.

Invalid reports retain a fixed diagnostic category in the saved failure message:
stream corruption/incomplete completion, output limit, JSON syntax, schema
constraint, case coverage, domain validation or credential rejection. Schema
errors identify a bounded field path/constraint; model output, unexpected property
values and parser exception text are not saved. The safe session ID and observed
usage remain in the failed provider execution. Formatting failures do not trigger
availability fallback to Gemini.

At the configured step limit, OpenCode 1.19.3 appends a prose-summary instruction
that conflicts with the report schema. The managed provider guards replace only
that trailing harness instruction on the final request, retaining the original
task, schema and evidence history. Native OpenCode uses an auth-plugin fetch hook
on its existing SDK and endpoint; custom providers use the model wrapper. Both
reserve one tool-free JSON request within the configured step budget and block
further model requests. Native tools are also rejected after finalization starts.
Strict JSON, schema, credential and per-case coverage validation still apply.
This prevents the known instruction conflict; it cannot guarantee model compliance.

`opencode-final-turn-smoke.mjs --baseline` reproduces the conflict offline with
the pinned CLI and built-in OpenCode SDK. Without `--baseline`, it checks a valid
five-case report at the step limit. `opencode-offline-smoke.mjs` checks the custom
provider at the same limit, including bounded tool output and usage accounting.
These probes use synthetic responses and credentials, with networking disabled.

Every invocation has a lease-fenced, idempotent execution record in the attempt's
JSON runtime metadata: provider, requested/resolved model, phase/group, sequence,
status, times, normalized failure, session id and observed counters. Interrupted
started records display unknown usage. No raw prompt, transcript, tool arguments
or results are persisted in this ledger; opt-in detail stays in Docker logs.
Execution ids are deduplicated; checkpoint aggregates are not counted again.

Cursor's OpenCode display counters can represent synthetic context occupancy.
The adapter instead uses the provider's raw TurnEnded counters: inclusive input,
cache-read/write subsets, and output including reasoning. Google uses its SDK
response counters. Missing/invalid counters remain unknown and never become a
fabricated zero. Both carry `source: opencode_provider`, `coverage: partial`.

The UI includes failed-provider work and shows provider/model rows. Verified
Composer rates remain reference estimates; Google/unknown model rates remain
unpriced until separately verified. Mixed aggregates never inherit one model's
rate. Historical Cursor CLI/Codex data retains its existing interpretation.
Requested model ids are never presented as independently confirmed resolutions.

Runtime metadata records `harness=opencode`, exact OpenCode/provider versions,
primary/fallback model ids and a non-secret policy fingerprint. The existing
`REPAIR_AGENT_TIMEOUT_MS` (default 1,200,000) and
`REPAIR_BUILD_TIMEOUT_MS` (default 3,600,000) remain the overall budgets; retries
and fallback do not restart them. The legacy timeout env alias is still accepted.

### Cutover and rollback

Deploy backend/UI compatibility before switching the worker. Preserve opt-ins,
queue state, existing reports, checkpoints and publication markers. Drain the old
worker and keep only one queue consumer during cutover. Build/readiness checks do
not replace the running daemon automatically.

Keep the previous direct-Cursor image and its Compose configuration. Rollback
means stopping OpenCode and deploying that prior image/configuration, never
changing harness implicitly within an investigation. Preserve the work volume
and let lease recovery resume accepted groups. Do not delete database records,
reopen completed jobs, remove PRs or run `docker compose down -v` for rollback.
The backend QA-request marker and publisher authorization remain enforced.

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


### Ordered direct / OpenCode free DeepSeek chain

The supplied template sets `REPAIR_PRIMARY_PROVIDER=opencode` for both text and image evidence:

1. OpenCode `deepseek-v4.1-flash-free`, through the pinned OpenCode harness using the official public credential.
2. Direct DeepSeek `deepseek-flash`, with `DEEPSEEK_API_KEY`.
3. Gemini (`REPAIR_GEMINI_MODEL`, default `gemini-2.5-flash-lite`), with `GEMINI_API_KEY`.

Set `REPAIR_PRIMARY_PROVIDER=deepseek` to reverse the first two providers. Cursor credentials are not required or preflighted in either mode. The compatibility default remains `REPAIR_PRIMARY_PROVIDER=cursor`; its optional image primary is controlled by `REPAIR_DEEPSEEK_ENABLED`. Both ordered modes require the direct DeepSeek key. Gemini can be disabled explicitly, leaving the two DeepSeek routes.

Each non-final provider gets at most one short retry for rate limits/transient errors; quota errors advance immediately. Each switch restores the pre-call workspace. Time is reserved for every remaining provider. Selection advances in order and persists per phase across batches. Invalid reports, authentication errors, unsafe changes, and lost leases do not authorize fallback. Up to five executions per batch/phase are retained, with separate provider identity and usage. The backend must advertise `orderedProviderFallback`; direct-first mode additionally requires `directDeepSeekPrimary` before the worker may claim jobs. Deploy the updated backend before rebuilding/restarting a worker with direct-first configuration. No database migration is required.

`REPAIR_OPENCODE_CONCURRENCY` defaults to 1 independently of the direct DeepSeek and Gemini concurrency limits. Pool cooldowns distinguish the free endpoint from the paid API. Free availability is temporary and rate limited; a successful model catalog check is not proof of inference availability. Only the exact free model identifier receives a zero price estimate. Direct DeepSeek and Gemini remain unpriced until reference rates are configured.
