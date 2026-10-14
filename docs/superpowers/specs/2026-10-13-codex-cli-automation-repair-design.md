# Daily automation repair with Codex CLI

**Date:** 2026-10-13

**Status:** Manual durable job queue, Codex CLI worker service, live job UI, workflow-derived multi-repository support, per-test-run opt-in, encrypted publishing credentials, and unvalidated draft PR publication are implemented. QA reproduction/validation and daily scheduling remain follow-up work.

**Initial repository:** [`ninja-van/qa-cs---py`](https://github.com/ninja-van/qa-cs---py). Repairs now use the repository recorded by each test-run workflow, so one worker can serve multiple QA repositories.

**Scope:** Automation code repairs, with Codex CLI running on the Testsaurus VPS.

## User requirements

- Investigate completed automated test-run failures on a daily basis.
- Give the agent access to the automation repository and failure evidence.
- Repair automation code first: page objects, step definitions, helpers, and fixtures.
- Use the existing Codex CLI harness with account authentication, without introducing LLM API keys or direct model calls into this feature.
- Run the worker in Docker or equivalent isolation on the VPS hosting Testsaurus.

The CLI still communicates with hosted models. Account authentication changes credential management and usage billing; it does not make inference local or remove the need for internet access. Existing Testsaurus AI features are outside this change.

## Proposed MVP

The implemented checkpoint starts with a manual **Queue repair** action on an automated execution. A future daily scanner will create the same durable repair job through the existing scheduler. The worker processes one job at a time with one dedicated Codex login on one trusted runner.

The current worker first classifies failures in a read-only stage. Retry recommendations contain reasoning only, without a scenario rerun or dispatch. Only a supported automation-defect decision permits an unvalidated patch candidate; when project settings permit it, Testsaurus can create an explicitly unvalidated draft PR. Human review and merge are required. QA reproduction and validation are future work, so the system does not claim a successful repair or change code solely to obtain a green result.

Keep the original failed execution and its artifacts intact. Save reproduction and validation results under the repair attempt; do not use the existing in-place GitHub rerun operation, which resets historical results. If verification is reported as a Testsaurus execution, create a separate execution explicitly linked to the repair attempt.

## Existing Testsaurus integration points

- `backend/src/test-runs/test-run-execution.entity.ts` captures execution identity, repository, workflow, branch, commit, and job-plan YAML.
- `TestRunItem` stores case references, Gherkin snapshots, step statuses, error logs, and error stacks. `TestRunArtifact` stores item and step evidence.
- `backend/src/scheduler/` discovers `TaskExecutor` implementations and records scheduled execution history.
- `GithubTestRunDispatchExecutor` already supports scheduled automated runs.
- GitHub integration currently resolves an actor's encrypted PAT. Repository write permissions for PR publishing must be checked separately from workflow dispatch access.
- Production application and database Compose projects have separate lifecycles. The repair worker must not modify the data stack or receive its credentials.

The scheduler should enqueue work and finish promptly. It should not keep a scheduler execution open for the entire coding session.

## First repository: verified facts

Reviewed the remote `master` commit `456e25f63f2b977993d80ea0c202dd614681a2d7` on 2026-10-13. These facts describe that revision, not a guarantee about future revisions.

| Area | Repository behavior |
|---|---|
| Runtime | Python 3.12, `uv`, pytest-bdd, and Playwright |
| Test entry point | `uv run -m nv.base.nv_runner` with tags, test-data profile, and automation mode |
| Private dependencies | Ninja Van packages from the authenticated Nexus `NV` index |
| Browser authentication | Saved browser state and API token under `.auth/`; scenarios can select named users |
| Evidence | JUnit, Allure, pytest HTML, and Playwright traces under `nv_reports/` |
| CI | `.github/workflows/run-test.yml` uses self-hosted GKE runners, a GAR automation image, and additional runner/common-script repositories |
| Agent guidance | `AGENTS.md` delegates to `CLAUDE.md`; read the guidance at the checked-out execution commit |

The three screenshot cases are identifiable in source:

| Case | Feature | Related code / tags |
|---|---|---|
| `TC-6185` | `tests/features/web/cs_report.feature` | `src/pages/cs/report_page.py`, `tests/steps/web/cs_report_steps.py`, `report_visibility` |
| `TC-31201` | `tests/features/web/cs_previous_cases.feature` | `src/pages/cs/previous_cases_panel.py`, `tests/steps/web/previous_cases_steps.py`, `previous_cases` |
| `TC-32666` | `tests/features/web/cs_dashboard.feature` | `src/pages/cs/dashboard_page.py`, `tests/steps/web/cs_dashboard_steps.py`, `dashboard_access` |

The report and dashboard cases both authenticate as `team_lead`. This is an investigation lead, not an established root cause. The report scenario also assigns a user's role through an API, so validation needs a dedicated QA account and cleanup of modified state.

The existing workflow supplies a Gemini credential for optional framework AI features. The repair harness must not inherit that credential. Confirm that the selected scenarios run with those features disabled; if they require them, report that incompatibility rather than silently adding an LLM key.

## Deployment and responsibility boundaries

```text
Testsaurus backend + scheduler
  -> PostgreSQL repair jobs
  -> trusted VPS supervisor claims a job over a restricted backend API
     -> isolated, disposable Docker job container
        - pinned automation checkout
        - failure evidence and execution configuration
        - Codex CLI with account login
        - Python / uv / Playwright runtime
     -> trusted validation runner
     -> trusted publisher opens a draft PR
  -> Testsaurus exposes attempt history and PR link
```

The supervisor owns container creation, cancellation, log collection, cleanup, and reporting. Docker control belongs only to that trusted process; the agent container receives no Docker socket, Testsaurus deployment checkout, database credentials, or production environment file.

Use a separate worker Compose project or host service with its own environment and restricted network. Do not attach the job container to the application's shared database/MinIO network merely for convenience. The supervisor can broker the job's evidence and artifact uploads through the backend.

Give each attempt a fresh checkout and evidence directory. Persist the dedicated Codex authentication storage securely between jobs, including refreshed credentials. Apply CPU, memory, disk, process, and wall-clock limits before starting a job. Pin the CLI and runtime image versions and record them in the attempt.

Only explicitly configured, trusted private automation repositories are eligible. Repository content and failure logs can contain instructions; the worker's trusted policy controls credentials, environment destinations, writable paths, publishing, and validation. A prompt alone is insufficient to enforce those boundaries.

## Authentication

There are three independent identities:

1. **Codex account:** bootstrap with `codex login --device-auth` when available, or seed authentication from a trusted machine. Preserve the CLI's refreshed authentication cache. Do not reuse the runner's credential copy across concurrent jobs or another machine.
2. **GitHub identity:** checkout requires repository read access. Keep branch/PR write credentials in the trusted publisher, outside the agent's execution environment. A scoped existing PAT can support the MVP; a GitHub App is a later option.
3. **Worker identity:** a narrowly scoped machine credential allows the supervisor to claim assigned jobs and report results. It is not an LLM API key and is not passed to the agent. Enforce repository/project assignment and a job lease on every worker operation.

Nexus and QA-environment credentials are additional runtime dependencies. They must be provisioned explicitly, scoped to test access, and excluded from logs and patches. Codex account authentication itself is sensitive and may be accessible to code running with the same OS permissions; this is why the initial design requires trusted repositories and isolated workloads.

Account authentication is an advanced automation path. OpenAI documents preserving refreshed account credentials on trusted private runners and excludes public/open-source repository workflows from that guidance. Usage follows the account's allowance and can require waiting for a reset. Sessions can also require manual reauthentication.

## Job lifecycle and persistence

Backend module: `backend/src/automation-repairs/`. The worker is a separate Compose project in `docker-compose.repair-worker.yml` with its own image and persistent Codex auth volume.

- **RepairPolicy:** project, eligible test runs/repository, credential owner, environment profile, runtime image, daily cadence/timezone, enable flag, allowed paths, and attempt limits.
- **RepairJob:** source run/execution, affected item identities including outline rows, immutable evidence manifest, automation SHA, policy version, failure fingerprint, status, and timestamps.
- **RepairAttempt:** job, attempt number, worker/lease, phase, CLI/runtime versions, agent session ID, diagnosis, patch artifact, verification records, and outcome. The current checkpoint persists attempt history and leaves unavailable runtime, session, and validation metadata null.

Current phases: `queued -> preparing -> triaging -> investigating -> proposing_patch -> finished`. Retry, investigation, and insufficient-evidence decisions finish after triage without edits. Reproduction and validation phases remain follow-ups.

Terminal outcomes: `pr_ready`, `no_change`, `needs_human`, `failed`, `cancelled`, or `timed_out`. Authentication/usage pauses must be visible with a reason and a resume condition; do not retry them in a tight loop.

Use PostgreSQL for the initial queue instead of introducing Redis. Claims must be transactional, with a heartbeat, an expiring lease, and a fencing token. Reject late writes from stale workers. Lease expiry must stop or reconcile the old container before starting a replacement against the same account storage.

Deduplicate manual/scheduled requests transactionally by source execution and selected failure identity. A separate recurrence fingerprint should recognize the same case/error across later executions and reuse the investigation or link an existing PR. Explicit retries create a new attempt. Persist a daily scan watermark and check whether newer executions already passed the same cases.

Group related failures for investigation, but require evidence before treating them as one defect. Start with bounded groups and one active job globally. Exclude the agent's own validation executions from daily discovery to avoid recursive repair jobs.

## Context and repair contract

Freeze the source execution ID, test references and outline indices, snapshot steps/background, errors, artifact identifiers/checksums, workflow inputs, job-plan YAML, environment profile, data profile, and automation commit SHA. Record the target application's deployed version when available; an automation SHA alone does not identify the application build.

Resolve the actual checkout SHA from CI when the stored commit is missing. Do not substitute today's branch head for a historical failure. Pin any external runner scripts or private package versions used to reproduce the run where possible.

Read the relevant feature, step definitions, page objects, helpers, and repository guidance. The entire checkout is available for search; there is no requirement to send every source file to the model. A fix in an installed shared library should result in a diagnosis for that library, not an unreviewable edit inside `.venv/`.

Invoke Codex as a subprocess with explicit argument arrays and stdin, not interpolated shell commands. Use `codex exec --json`, `--output-schema`, and `--output-last-message` to collect progress and a structured final report. Configure sandboxing, network access, and unattended command policy against the pinned CLI version; do not depend on a human approval prompt in a background job.

The final report proposes a classification (`automation_defect`, `suspected_application_bug`, `environment_or_data`, `not_reproduced`, or `unknown`), evidence, changed paths, attempted commands, and remaining limitations. The trusted worker determines success from actual artifacts and verification, not the report text or CLI exit code alone.

## Reproduction and validation

Before editing, preflight GitHub access, Nexus installation, QA endpoint reachability, required user sessions, browser startup, environment profile, and scenario collection. Do not execute live production email-to-case or other production-only modules. Use exact eligible feature/case selection rather than an unfiltered `pytest tests/` command.

The repository documents this runner pattern:

```bash
uv run -m nv.base.nv_runner \
  --tags '<validated tag expression>' \
  --test-data '<execution data profile>' \
  --automation-mode web \
  --ignore-previous-errors
```

`--ignore-previous-errors` prevents stale rerun state from overriding the intended selection. Exact `TC-*` / outline-row filtering through the NV framework still needs verification. Never assume a tag expression executes only one case; check collected identities and fail when the target is absent, ambiguous, or zero tests run.

Capture baseline failure evidence. If the case cannot reproduce, report that result without claiming a repair. Reset or isolate QA data between baseline and patched runs, especially for scenarios that mutate accounts, roles, or reusable named records.

After editing, the trusted worker checks the diff against the configured path policy, applies it to a clean checkout, and runs the selected scenario plus related regression cases. Shared-helper edits require broader coverage. Preserve the original expected behavior: deleted assertions, changed expected results, skipped cases, weakened checks, and report/status manipulation cannot qualify as an automatic repair.

The target repository's guidance asks for `uvx ruff check .` and `uv run pyright`. Provision those tools explicitly and distinguish baseline failures from new failures. Disable optional automatic locator healing and unrelated metrics/result publishing during validation where the framework supports it; verify those controls in preflight.

A draft PR includes the source execution, root-cause evidence, patch scope, baseline and validation results, and limitations. Before publishing, recheck the base branch and repeat necessary validation if the patch is moved onto a newer commit. Publishing is idempotent: recover a previously created PR rather than opening duplicates after a crash.

## API and UI

- Manual create/list/detail operations are implemented under `/test-runs/:runId/automation-repairs`; reads use `READ_TEST_RUNS`, and job creation uses `WRITE_TEST_RUNS`.
- Worker claim/heartbeat/complete operations use a separate `AUTOMATION_REPAIR_WORKER_TOKEN`, not a model API key or user API key. Claims include the worker's repository capability and attempt runtime metadata; the backend must enforce the capability assignment and lease fencing before production rollout.
- The page shows live persisted job status, diagnosis, event history, and a proposed diff. It no longer uses sample cases or simulated phases.
- Project repair settings hold the optional base-branch override, latest-branch versus failed-commit mode, automatic draft publication behavior, and an encrypted GitHub publishing credential. Repair itself is opted into per automated test run and is off by default for new and existing runs; there is no project-wide pause switch.
- The page exposes unvalidated patch status and draft PR links. QA reproduction/validation evidence, daily recurrence, and full cancellation/retry controls remain follow-up work.

The manual MVP reuses `READ_TEST_RUNS` for reads and `WRITE_TEST_RUNS` for queue creation. Before enabling scheduled repairs or PR publishing, add explicit repair-management and repair-execution scopes, mirror them in backend/frontend enums, and support them in role provisioning. Scheduled work must recheck the policy owner's authorization.

Frontend implementation must read `DESIGN.md` and use the existing design tokens. Keep CLI credentials and deployment administration out of normal test-run UI; display worker readiness and actionable login/environment failures instead.

### Current implementation

The **Repair agent** tab remains at `?view=repair-lab`. It uses failed cases from the selected execution, lets users queue one or more cases, and displays persisted job status, activity, diagnosis, and the worker's proposed diff.

The worker is a separate Compose service and has no Docker socket or database/storage network access. It checks out the selected workflow repository, pins the fetched SHA for latest-branch repairs (or uses the recorded execution SHA), gives Codex a copy without `.git` or GitHub credentials, permits changes only under `src/` and `tests/`, and returns an unvalidated patch. QA test profiles and exact scenario selection are not provisioned, so it does not claim reproduction/validation. Testsaurus may publish that candidate through its separate encrypted publisher as an explicitly unvalidated draft PR. See `docs/automation-repair-worker.md` for VPS setup.

## Implementation sequence and acceptance

1. **VPS preflight:** confirm private package/QA connectivity, account login persistence, exact case selection, and runs without framework LLM credentials. Do not run the screenshot cases against a live environment until that profile is configured.
2. **Manual investigation slice (implemented):** persisted repair jobs and attempts, project-scoped user API, per-run opt-in, workflow-derived repositories, worker API with runtime metadata, separate Codex CLI service, bounded patch capture, live UI, and encrypted unvalidated draft PR publication.
3. **Validation and review flow (follow-up):** QA profile, exact scenario selector, baseline and patched reproduction, validation evidence, base-branch drift revalidation, idempotent recovery hardening, and cancellation.
4. **Daily operation (follow-up):** scheduler enqueueing, recurrence deduplication, daily watermark, authentication/usage pause handling, and artifact retention.

Required checks include cross-project authorization, simultaneous enqueue/claim, stale-worker completion rejection, cancellation that kills the process tree, credential/log redaction, exact outline selection, zero-test rejection, unchanged source execution, behavior-preserving patch validation, and duplicate-PR recovery. Exercise subprocess handling with a fake CLI before spending account allowance. A real smoke test uses a disposable branch and an explicitly configured QA profile.

## Open deployment decisions

- Which Testsaurus project/run IDs are opted in, and what is the daily cadence/timezone?
- Can the VPS reach Nexus, the CS QA environment, and any internal services the selected scenarios need?
- Which QA data profile and dedicated sessions should be used, and how are those sessions renewed?
- Will validation execute on the VPS or on the existing private CI runners if network access differs?
- Which GitHub identity can read the dependencies and publish draft PRs?
- Which pinned runtime image and Codex version will be provisioned?

These details are not established by repository access. The feature must surface them as setup requirements rather than inventing credentials, environment destinations, or successful validation results.

## References

- [Codex non-interactive execution](https://learn.chatgpt.com/docs/non-interactive-mode)
- [Codex authentication and device login](https://learn.chatgpt.com/docs/auth)
- [Maintaining account authentication on trusted private runners](https://learn.chatgpt.com/docs/auth/ci-cd-auth)
- [Account usage and pricing](https://learn.chatgpt.com/docs/pricing)
- [Target repository README at reviewed commit](https://github.com/ninja-van/qa-cs---py/blob/456e25f63f2b977993d80ea0c202dd614681a2d7/README.md)
- [Target workflow at reviewed commit](https://github.com/ninja-van/qa-cs---py/blob/456e25f63f2b977993d80ea0c202dd614681a2d7/.github/workflows/run-test.yml)
- [Target dependency configuration](https://github.com/ninja-van/qa-cs---py/blob/456e25f63f2b977993d80ea0c202dd614681a2d7/pyproject.toml)
- [Target agent guidance](https://github.com/ninja-van/qa-cs---py/blob/456e25f63f2b977993d80ea0c202dd614681a2d7/CLAUDE.md)

The accepted read-only classification scope and retry-as-reasoning behavior are specified in `docs/superpowers/specs/2026-10-13-automation-failure-triage-design.md`.
