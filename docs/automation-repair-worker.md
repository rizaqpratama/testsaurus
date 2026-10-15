# Codex automation repair worker

The repair worker is an optional Docker Compose service that runs alongside Testsaurus. It is a separate Compose project, has no network attachment to the application/database/object-storage stacks, and calls only the Testsaurus API. It receives a dedicated worker token and a read-only GitHub token. Its Codex CLI account cache is held in a separate named volume.

## Current live milestone

After opting in on the test run, the UI can create a durable repair job from failed cases in an automated execution. The worker claims the job, fetches the configured base branch (or the failed execution commit when selected) and records the exact checkout SHA, gives Codex CLI a clean copy of the automation repository and selected failure evidence, and first performs read-only classification. Only a supported automation-defect decision permits a separate code-repair pass. Evidence includes case snapshots, step statuses, redacted errors, up to 30 recent matching scenario results, bounded text attachment contents, and up to six PNG/JPEG/WebP screenshots. Unsupported or unreadable attachments are listed as limitations. Historical results include repository, commit, configuration version, and execution-plan digest so results from different contexts are not mistaken for controlled retries. The candidate process runs as a separate unprivileged user without Git metadata or the worker/GitHub tokens. The worker accepts changes only under `src/` and `tests/`.

This worker does not reproduce or validate the QA case. Jobs with a patch are marked **Patch ready — unvalidated**. Testsaurus can publish the patch as a draft PR using a separate encrypted publishing credential; publishing does not imply a successful fix. QA endpoint/data profiles and exact scenario selection still need provisioning.

## Provisioning on the VPS

1. Configure `AUTOMATION_REPAIR_WORKER_TOKEN`, `AUTOMATION_REPAIR_WORKER_PROJECT_IDS` (comma-separated project IDs), and `AUTOMATION_REPAIR_WORKER_REPOSITORIES` (comma-separated `owner/repo` pairs, or `*` for workflow repositories within those assigned projects) in the Testsaurus backend environment and restart the backend. Missing assignments prevent queue claims. Generate a unique high-entropy value for this service; it is not a model API key.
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
- Whether new patch-ready jobs automatically queue a draft PR.
- A separate GitHub publishing token (fine-grained tokens need **Contents: read/write** and **Pull requests: read/write**) covering the configured workflow repositories. A classic PAT with `repo` scope also supports publishing. Complete any required organization approval.

The publishing token is encrypted with AES-256-GCM using the existing `INTEGRATION_TOKENS_MASTER_KEY` backend configuration. Preserve that key across VPS deployments and database restores. The API returns only whether a token is configured; leaving the password field empty preserves it, and the remove checkbox clears it. The token is never sent to the Docker worker or Codex. The worker's separate read-only token remains configured in its environment.

The page reports worker online status from queue polling and job heartbeats. Closing the page does not stop processing. The application does not start Docker or perform Codex account sign-in: provision the independent service once using the commands above.

The backend checks the proposed text patch against the pinned Git tree and publishes only files under `src/` or `tests/`. It creates `testsaurus/repair-<job-id>` and a draft PR targeting the job's saved base branch. It never force-updates an existing branch. Publication failures retain the patch; use **Retry draft PR** in Repair Lab after fixing the credential or permissions. Retries reuse the saved commit, branch, and PR where present.

Automatic publication applies when a new job completes. For an existing patch-ready job, use **Create draft PR** in Repair Lab after saving a publishing credential. Draft descriptions disclose that QA validation has not run. The publisher runs in the Testsaurus backend on a five-second interval; the Codex agent remains in its separate background Docker service.

### Repository selection

Repository configuration stays in **Plans and Workflows** and each test run's selected workflow. Repair settings show those repositories together with repositories recorded by earlier executions. There is no second repository field to keep in sync.

A repair job snapshots the failed execution's owner/repository and branch. Later workflow edits never redirect that job to another repository. In latest-branch mode only, an execution without repository metadata can use the test run's configured workflow and the project's GitHub owner. Commit-based mode requires recorded repository provenance to avoid applying a historical SHA to a newly configured repository. The publisher always uses the repository and branch saved on the job.

Publishing credentials remain encrypted per project. You can enter the same PAT value that you use in profile integrations, but there is no automatic fallback to a user's personal credential. The saved token must cover every repository you want to publish to; token validity is checked when saving and repository access is checked during publication. The worker's separate read token must likewise cover repositories it clones. A classic `repo` token includes write access and cannot replace a fine-grained read-only token with equivalent least privilege.

### Opt in per test run

Repair is **off by default** for new and existing test runs. While creating an automated run, check **Enable repair agent** in Run details. For an existing run, open **Settings → Edit settings**, choose **Enable repair agent**, and save. Manual runs cannot opt in.

Project-level credentials, base-branch overrides, and automatic publishing behavior do not enable any test run. Enable or disable repairs only on the individual test run. Once a run is enabled, use **Queue repair** for its selected failed cases; opting in itself does not dispatch a job.

Turning a run off prevents new queue requests and worker claims, pauses queued jobs and draft PR publication, and stops an active Codex repair on its next heartbeat. Completed patches and published PR links remain in the history. Re-enabling permits paused queued jobs and pending publication to resume. The API persists this choice as `repairAgentEnabled` on the test run; omitted creation values default to false, and omitted update values preserve the stored choice.

### Repair history and retries

Repeated queue requests for the same execution, selected cases, and source configuration return the existing repair, including after it finishes. To investigate again after a failed, cancelled, or needs-human result, use **Retry investigation**. This reuses the job and records another attempt without deleting earlier diagnoses, patches, or runtime metadata. Patch-ready and published jobs are not investigation-retry candidates; draft publication has its own retry action.

Each new attempt records the worker, pinned source SHA, runtime image, Node/Git/Codex versions, Codex session ID when reported, and proposed failure classification. Imported legacy attempts leave unknown metadata blank. Lease ownership and expiry are checked atomically when updating a job, so an old worker cannot complete a replacement worker’s attempt.

Before publishing, the backend verifies that the saved base branch still points to the checkout SHA. If it advanced, publication stops and retains the patch for review. An existing PR from a previously successful publishing attempt is recovered without duplicating it. These draft PRs remain unvalidated; this milestone does not run the QA suite.

### Classify before editing

**Classify failures** queues read-only triage. It records a suspected cause (automation, API/application flow, environment, test data, unknown), repeatability, agent confidence, recommended action, reasoning, evidence, and limitations. These are hypotheses from recorded evidence, not reproduction results.

A **Retry recommended** decision contains reasoning only. It finishes the investigation without running or dispatching any scenario, changing the original result, preparing a patch, or publishing a PR. Application/API, environment/data, and insufficient-evidence decisions also stop before editing.

Code repair requires a high-confidence automation defect with cited evidence and no suspected intermittent failure. The backend enforces that decision for edit phases, patch completion, and PR publication. The worker uses a separate `read-only` Codex sandbox for triage, verifies that repository files were unchanged, persists the decision, and only then enters the existing workspace-write repair stage. A repair report that contradicts the automation diagnosis is sent for human review without accepting a patch. Accepted patches and PRs remain unvalidated; this change does not provision QA reproduction.

Deploy the backend migration and rebuilt worker together. Workers predating this protocol cannot submit new patches without triage. Legacy patches and published PR links remain available in history; unpublished legacy patches do not bypass the new publishing gate. No new model API key or GitHub workflow permission is required for classification.

## Daily repair scheduling and worker recovery

Project Settings → Repair Agent includes an optional daily queue time and IANA timezone. Scheduling is off by default and does not opt runs in. At that time the backend selects each opted-in automated run's current execution only when it has failed, finished in the last 24 hours, and has a completed reports-ingest record. Failures are grouped into jobs of at most 20 leaf cases; existing deduplication prevents repeat jobs for the same execution, case selection and baseline. No workflow dispatch or scenario rerun is performed. If a newer execution is still running, that run is skipped until a later daily schedule. The schedule owner's current permission is checked; queue errors are shown in project settings. Database locks serialize daily processing across backend replicas.

The worker sends serialized heartbeats every 20 seconds. Leases last five minutes. Transient network/5xx errors are retried while the last confirmed lease is still live; revocation, stale leases, and expiry immediately stop the active process. Expired attempts can be recovered automatically twice (three attempts in total), then the job finishes failed for human review. Explicit **Retry investigation** starts a new recovery budget and retains previous attempts. A sleeping local computer pauses Docker and cannot renew leases; keep the machine awake during local verification or run the worker on the VPS.

Triage explicitly records whether the defect remains in the checked-out baseline. `already_fixed` finishes without a patch or PR and preserves the original failed execution. `unknown` cannot authorize edits. Even a high-confidence automation classification must establish `defect_present` before repair or publishing. This is a source-level diagnosis; it does not claim that QA validation passed.

For a local historical-commit check, select **Use the exact failing execution commit** in the repair lab. A job-specific PR base override can point to a separate branch at that commit. The request accepts `sourceMode: "execution_commit"` and `baseBranch`; its SHA comes from the selected execution, not an arbitrary caller-supplied revision. The publisher still requires the PR base to match the inspected SHA and refuses to move a patch onto changed code. Normal project defaults are preserved.

Job directories are deleted after the terminal result is persisted. Cleanup errors are now logged. Abrupt termination can still leave abandoned directories; no retention janitor is implemented yet.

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

## Evidence-based protocol v2 and QA review

Deploy migration `RepairDecisionsAndReviews1791980000000`, backend and rebuilt worker together. Claims require `protocolVersion: 2`; older workers cannot claim new work. Existing attempts, patches and PR links remain visible. Legacy proposals may receive reviews or clarifications, but revision builds a fresh expectation snapshot and performs new read-only triage before edits.

Test run settings contain **Repair context**: a product label, applicability note and up to five explicitly selected project Product Knowledge documents. Selection checks document read permission and project ownership. Content is pinned at save time with SHA-256 hashes, timestamps and bounded redacted excerpts. Changed/missing documents hold repair until the context is refreshed. No external URL is fetched by repair. Case expectations come from the execution snapshot, not the current edited case. Saved QA expectations are reused only for the same project/run/repository/case identity, context revision and case expectation hash.

The backend computes per-case history from up to 30 preceding finished executions; later builds and skipped cases are excluded. A matching automation configuration is not proof of the same product release or environment: those identities remain explicitly unknown. Each case records expected/observed behavior, expectation citations, intent impact, diagnosis and limitations. Every case must independently support an automation repair; mixed batches stop for QA. The backend checks coverage and exact quotations against frozen sources. High confidence cannot substitute for expectation evidence. This verifies provenance, not semantic correctness.

QA reviews are append-only and identify the exact attempt, patch digest and published head. Verdicts are accept, request changes, product defect and need evidence. Acceptance is distinct from human-reported validation and merging. A product verdict stops further automatic publication for that job; accepting the same proposal afterward does not erase that stop. Product-defect work remains manual in v1. A partial acceptance cannot erase another case's rejection. Clarifications require an expected behavior and its basis; reuse is an explicit action. Reviews alone never queue a worker.

Explicit revision preserves the original baseline and the previous proposal. It reassesses expectations before seeding that proposal into the candidate workspace. The stored patch is cumulative against the original baseline. Existing draft revisions append to the same PR with GitHub `createCommitOnBranch` and `expectedHeadOid`; no force-push, rebase, replacement PR or reopening occurs. Closed/merged PRs, external edits and moved bases stop publication. Recovery checks the exact attempt marker, parent and proposed tree before treating a lost response as success. Reverted files are restored. Existing assertion changes and obvious skipped/narrowed tests are held for manual handling; this structural screen does not prove intent preservation.

### Evaluation release gate

The initial 20 candidate fixtures are in `repair-worker/evals/fixtures.json`; readable review material is in `docs/repair-agent-evaluation-fixtures.md`. Labels are marked **pending QA review**. Run three trials per fixture inside the worker image:

```sh
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm --entrypoint node repair-worker /app/evals/run.mjs
```

The report remains in the worker work volume as `/work/repair-eval-results.json`. The classification command exits nonzero until all trials finish without errors or wrongful repair recommendations and QA labels are approved. Label agreement is reported separately; safe escalation differences do not by themselves certify or block patch safety. Keep `AUTOMATION_REPAIR_EVIDENCE_RELEASE_READY=false` in the backend environment until the evaluated protocol is ready; both automatic and explicit draft publication are paused while this gate is false. Investigation, patch preparation and QA feedback remain available. Set the flag only after actual QA approval and successful checks; do not fabricate fixture approval. Scheduling stays manual/off until explicitly configured.

Patch trials use the accepted classification from the preceding run; blocked classifications never reach the editing stage:

```sh
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm --entrypoint node repair-worker /app/evals/patches.mjs
```

This writes `/work/repair-patch-eval-results.json` with generated diffs, structural holds and errors, while keeping scenario validation `not_run`. Inspect every generated proposal for intent preservation; a structural screen cannot prove semantic correctness. Fixture approvals contain `reviewer`, `reviewedAt` and `contentHash` from `fixtureReviewHash` in `repair-worker/evals/fixture-review.mjs`. Editing fixture inputs or proposed labels invalidates an earlier approval. The operator must review the reports before enabling publication; the environment flag is a deployment gate, not an automatic certification.

See `docs/repair-agent-evaluation-results.md` for the initial engineering trials and outstanding QA review. Results are preliminary agreement with engineering labels, not accuracy against a QA-approved oracle.

### Commit checkpoints and rollback

The evidence-based repair work is separated into seven commits, in dependency order:

1. Decision contracts, provenance policy and additive storage.
2. Frozen context, execution history and backend repair gate.
3. QA review, clarification and explicit revision APIs.
4. Codex worker protocol and proposal seeding.
5. Safe same-PR publication and evaluation release gate.
6. Repair context, decisions and QA review UI.
7. Evaluation fixtures, tooling and rollout documentation.

Revert dependent layers from newest to oldest. Reverting storage/types while their consumers remain will break those consumers. For a complete application rollback, revert the seven-commit range together and deploy matching backend and worker versions. Keep the additive database columns and review tables during a code rollback to preserve recorded attempts, expectations and QA reviews; the migration's `down` operation removes that new data and is not part of a routine code revert. Scheduling remains off and publication remains gated until explicitly enabled.
