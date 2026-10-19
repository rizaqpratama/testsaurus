---
RequestFeedback: false
---

# Replace the repair worker's Codex runtime with Cursor CLI

Date: 2026-10-19
Status: approved, implemented, and running locally with verified company login and Composer smoke
Branch inspected: `codex/codex-cli-repair-agent-design` at `44bee1b`

## Outcome and scope

Run the existing Testsaurus repair investigation through company-funded Cursor
CLI. Replace the agent execution integration while preserving the repair product
and its existing backend contracts. Cursor supplies diagnosis and candidate edits;
Testsaurus continues to own eligibility, evidence, leases, checkpoints, accepted
patches, reports, and publication.

Use a direct Cursor replacement behind a small runner module. A configurable
multi-provider framework, provider picker, parallel agents, Cursor Cloud Agents,
and automatic fallback to Codex are outside this change. Keep the previous worker
image and Codex volume for operational rollback rather than maintaining two live
execution paths in the new worker.

### Behavior that must remain

- One investigation per execution/build, including all saved failed/error cases.
- Existing run opt-in, manual trigger, final-ingest trigger, and auto-queue switch.
- Existing protocol v2 endpoints, job states, five-minute leases, fencing,
  checkpoint revisions, recovery limits, and once-per-build uniqueness.
- Untouched baseline diagnosis, groups of at most 20 cases, then sequential repairs
  in one cumulative workspace; recovery preserves accepted work.
- Existing high-confidence automation-defect gate. Application, environment, data,
  intermittent, already-fixed, and insufficient-evidence findings retain their
  current non-editing outcomes.
- Existing source selection, pinned checkout SHA, evidence limits, case snapshots,
  screenshot support, and source-reference verification.
- Existing patch path/size restrictions and backend patch validation.
- At most one combined draft PR, published by the backend's platform GitHub
  identity. Publication retries reuse the saved patch and never rerun the agent.
- Existing Repair Lab layout, case findings, history, and handoff links.
- No QA reruns or workflow dispatches; proposed changes remain not validated.
- Existing build budget of 3,600,000 ms and per-call budget of 1,200,000 ms,
  capped by remaining build time.

Small changes outside `repair-worker/` are limited to accurate runtime metadata,
agent wording, and usage presentation. No database migration is expected: metadata
and usage already live in JSON. No change to Testsaurus' model-card system or
other AI features is included.

## What currently depends on Codex

| Location | Dependency to replace |
| --- | --- |
| `repair-worker/codex-runner.mjs` | Hardcoded model/effort, Codex flags, schema output, final-message file, image arguments |
| `repair-worker/codex-usage.mjs` | Codex JSONL events and dedicated session-log metrics |
| `repair-worker/worker.mjs` | Executable, sanitized environment, runtime/auth probes, sandbox probes, ownership, prompt wording, runner calls |
| `repair-worker/activity-log.mjs` | Codex event shapes and lifecycle labels |
| Worker Dockerfile, Compose, example env | CLI installation/version, user/home, auth volume, lock location, timeout name |
| Shared runtime metadata and backend DTO | `codexVersion` field |
| Backend status text and run opt-in description | Codex-specific product wording |
| Usage helper/component | OpenAI reference-price fallback and model display assumptions |

`build-runner.mjs`, `lease.mjs`, `process-runner.mjs`, shared repair policies, queue
services, and the publisher remain the orchestration boundary. Reuse them without
changing business behavior.

## Verified Cursor capabilities and remaining runtime checks

Official documentation checked on 2026-10-19 establishes headless print mode,
`stream-json`, model selection, account authentication, image paths in prompts,
and sandbox configuration. It does not establish a drop-in equivalent to Codex's
`--output-schema` or guaranteed per-call token counters. JSON transport output
must not be mistaken for a validated Testsaurus report.

Before integrating the worker, run a bounded compatibility spike in a disposable
Linux container. Record the actual CLI version and fixtures, with credentials and
repository contents removed. Do not install or authenticate anything as part of
this planning step.

The spike must resolve:

1. A repeatable official installation of a specific Cursor CLI release, including
   integrity verification where supplied, executable path, Linux dependencies,
   and how to prevent runtime auto-update/version drift in the immutable image.
2. Company account authentication on the worker host. Prefer account login in a
   dedicated volume; verify the printed-URL/browser flow from a VPS, persisted
   credential locations, refresh writes, and headless status checks. A
   `CURSOR_API_KEY` is an alternative only if the company's account setup requires
   it; do not silently switch to separately funded provider API keys.
3. An available model covered by the company allowance. The user selected Composer
   2.5 as the default (`composer-2.5`); `REPAIR_CURSOR_MODEL` can override it with
   another model from the authenticated account's model list.
   Do not assume the current `gpt-6-luna` identifier or `max` reasoning setting
   exists in Cursor. Record requested and reported model identity separately.
4. Large prompt input over stdin or a protected input file, without putting
   failure evidence, prompts, or credentials in process arguments.
5. Actual success/error/partial stream events, terminal report extraction, image
   reading, session IDs, and any supported usage fields.
6. Read-only triage and controlled repair on the target host with the current
   container hardening. Verify native file tools as well as shell commands;
   a successful shell-only sandbox probe is insufficient.

These are implementation gates. If Cursor cannot meet a required isolation or
report contract, record the failed probe and resolve that adapter limitation
before deploying. Do not weaken the repair rules to make the new CLI run.

## Implementation sequence

### 1. Build the Cursor runner and strict report boundary

Replace `codex-runner.mjs` with `cursor-runner.mjs`. Preserve the useful caller
contract: exit code, bounded stderr/stdout, raw report, validated structured value,
session ID, usage callback, and progress callback.

- Invoke Cursor through argument arrays, the existing process runner, and the
  existing unprivileged-user boundary. Use headless `--print`, `stream-json`, an
  explicit model, and enabled sandboxing with flags verified by the spike.
- Retain fresh agent sessions per call. Checkpoint recovery supplies accepted
  state through Testsaurus; do not resume an unrelated Cursor conversation.
- Read the supplied schema in the trusted runner and include its exact contract
  in the prompt. Extract the report only from the successful terminal result's
  `result` text. If that text includes progress commentary, use the final complete
  assistant message only as an exact terminal suffix boundary after the last tool
  call. Never accept intermediate messages or tool output as a report.
- Require exit code zero, one unambiguous successful terminal result, a JSON
  object within the existing 100,000-byte report limit, full schema validation,
  and the existing semantic parser. Reject malformed, missing, truncated,
  conflicting, or failed results. Do not repair invalid JSON by another model
  call or accept changes from a failed process.
- Add pinned worker-local Ajv dependencies and a lockfile to validate the existing
  generated schemas, including required fields and `additionalProperties`.
  Keep existing tolerant parsers for historical data; strict schema validation
  applies to newly generated output at this runner boundary.
- Preserve exact item-ID coverage, no duplicate findings/outcomes, enum/length
  rules, baseline references, and downstream automation edit gates.
- If a report file is still useful, the trusted wrapper writes it after parsing
  stdout. Read-only triage must not require the agent to write a report file.
- Reference the prepared screenshots explicitly in prompts using local paths.
  Keep the six-image and supported-type limits and record unreadable evidence
  as a limitation; never silently claim that an unviewed image was inspected.

### 2. Replace runtime setup, authentication, and isolation

Update `worker.mjs`, Dockerfile, Compose, and the example environment.

- Install the verified CLI release, retain Node 24, and retain the existing
  container resource limits, read-only root filesystem, dropped capabilities,
  and separate public-API networking arrangement.
- Use a neutral Linux user such as `repair-agent` with UID 10001. Adjust ownership
  and home paths consistently. Keep Git metadata, trusted checkouts, worker token,
  clone token, publisher token, and QA credentials outside agent access.
- Provision `repair_cursor_auth` separately. Preserve `repair_codex_auth` during
  rollout. Mount only the verified Cursor credential/state directories; keep
  policy/configuration under trusted wrapper control.
- Put the exclusive daemon lock in persistent Cursor worker state, outside the
  disposable candidate workspace. Never run old and new daemons concurrently
  during cutover even though their lock volumes differ.
- Preserve the explicit environment allowlist. Add only verified Cursor runtime
  requirements; if a Cursor key is needed, expose only that agent credential and
  include it in existing redaction. Agent auth is a required exception to secret
  isolation, as the Codex account cache is today; do not claim it is inaccessible
  to the CLI that must use it.
- Translate triage/repair policy into trusted Cursor sandbox configuration.
  Neither `--mode=ask`, prompt instructions, nor `--force` establishes an OS
  boundary. If the native CLI only isolates shell tools, use the existing
  bubblewrap dependency to constrain the full agent process as well.
- Prove source writes are denied during triage, repair workspace writes work,
  outside writes are denied, trusted resources are inaccessible, and child
  processes have no effective capabilities. Retain the post-triage source check
  and patch allowlist as additional checks.
- Exclude repository-supplied executable agent configuration (`.cursor`, MCP,
  hooks, and equivalent auto-loaded configuration identified by the spike) from
  candidate copying. Supply trusted worker settings; keep ordinary project
  guidance as context. Repository configuration must not activate tools, run
  hooks, or widen sandbox access. Do not automatically approve discovered MCPs.
- Startup verifies the CLI version, authenticated status, configured model, and
  both isolation policies before claiming any queue job. Missing authentication,
  blocked permissions, or incompatible sandboxing fails startup with a redacted
  actionable message. No interactive approval waits inside the daemon.
- Rename `CODEX_CLI_VERSION` to `CURSOR_CLI_VERSION` and the per-call timeout to
  `REPAIR_AGENT_TIMEOUT_MS`. Preserve its current duration; support the old timeout
  name for one transition with the new name taking precedence. The CLI version
  pin must be concrete before implementation is declared complete.

### 3. Adapt progress and usage without inventing measurements

Replace `codex-usage.mjs` with a bounded `cursor-events.mjs` collector and adapt
`activity-log.mjs` to normalized agent events.

- Handle arbitrary chunk boundaries, oversized lines, early termination,
  duplicate/partial assistant events, errors, and terminal results. Parse events
  before command-output capture truncates. Collect the final report separately
  from the shorter diagnostic log buffer.
- Preserve debug-off behavior, lifecycle logs, per-job/stage/group context,
  redaction, 300-event/128-KB limits, and 1,600-character lines. Forward only
  bounded public progress and tool/file summaries. Omit raw prompts, tool
  results, patches, final reports, authentication data, and session transcripts.
- Preserve cancellation of the full process tree on timeout, opt-out, lease
  loss, SIGTERM, and SIGINT. Agent calls cannot outlive the existing build budget.
- Normalize usage only when the verified interface supplies the required exact
  input/cached/output semantics. Unknown cached tokens must not become zero.
  If compatible counters are unavailable, submit `null` for the executed phase
  under the existing usage contract. Do not scrape undocumented private session
  databases or substitute estimated tokens for measurements.
- Keep unavailable usage explicit for interrupted calls and preserve accepted
  checkpoint/attempt accounting without adding duplicate event snapshots.
- Keep historical Codex estimates intact. Cursor records must not inherit the
  helper's GPT reference pricing: show unavailable cost until a verified model
  and suitable rate are known. Any future equivalent estimate must be labelled
  as such, never as a Cursor subscription charge. Mixed historical attempts
  retain their original identities and distinguish known totals from unknowns.

### 4. Make minimal metadata and wording updates

- Add optional `agentProvider: 'cursor' | 'codex'`, `cursorVersion`, and
  `requestedModel`/`resolvedModel` fields to shared runtime metadata and the backend
  DTO, with bounded validation. Record a resolved model only when reported.
- Preserve optional `codexVersion` for saved records and rollback workers. New
  Cursor attempts do not populate that field. Keep protocol v2 and all endpoint
  payload behavior otherwise unchanged; deploy DTO support before the worker.
- Use neutral “repair agent” wording in current backend status messages and the
  test-run opt-in description. Display Cursor identity in technical attempt
  details through existing metadata. Do not rewrite historical report text.
- Adjust the usage helper/component only as necessary for unavailable cost and
  provider-aware pricing. Keep the Repair Lab layout unchanged. Read `DESIGN.md`
  before touching frontend components and retain its token/component rules.

### 5. Verify preservation of the repair workflow

| Layer | Required evidence |
| --- | --- |
| Runner/report tests | Valid single/batch triage and repair; strict schema and semantic failures; missing terminal event; nonzero exit; report limit; screenshot paths; no prompt in argv |
| Event/log tests | Chunked/duplicate/oversized events; report survives log truncation; bounded redaction; missing counters stay unknown; debug off; errors do not leak credentials |
| Container preflight | Real Linux CLI/account, both native file and shell write denial, allowed repair write, protected credentials, zero child capabilities, no policy override via repository config |
| Lifecycle tests | Hung process, timeout, descendants, signal shutdown, opt-out, lease loss, existing checkpoint fencing and recovery |
| Existing build tests | Groups of 20, untouched triage baseline, cumulative fixes, resume without repeating accepted batches, non-edit findings remain non-editing |
| Backend compatibility | New optional metadata accepted, old metadata retained, protocol v2 unchanged, publishing gates/retry continue to pass |
| Usage/UI tests | Historical Codex values retained; Cursor unknown usage/cost; mixed attempts not mispriced or double counted; existing report/handoff rendering |
| Controlled smoke | Automation defect produces an accepted patch; environment/application/already-fixed cases produce none; screenshot evidence works; one report and at most one draft PR |

Run the existing worker Node tests plus new runner/event/runtime tests. Run the
targeted backend repair and frontend repair/usage suites, then repository
typecheck for changed TypeScript contracts. Reuse existing database-backed repair
uniqueness/publishing checks where their environment is available. Record
environment blockers separately from product failures.

The live smoke uses a disposable execution/repository or an explicitly approved
fixture, not a repeated investigation of an existing completed build. Validate
draft publishing in that fixture with the backend's existing publisher. Log
test-only IDs, source SHA, model, CLI version, and report outcome in a new
verification note; never record credentials or authentication tokens. This migration does not validate the QA
fix by running customer scenarios.

### 6. Update the runbook and cut over

1. Document the pinned build, funded account/model setup, login/status, auth
   persistence, preflight, start/stop, logs, and expired-login recovery.
2. Build and tag the Cursor image. Retain the exact previous worker image and
   deployment configuration for rollback; no auth-volume deletion.
3. Deploy additive backend metadata support and compatible frontend wording/usage
   handling first. Do not change the auto-queue flag or run opt-ins.
4. Drain active work to a terminal/checkpoint-safe state, then stop the old worker.
   If interrupted, use existing fenced lease recovery; do not reset investigations
   or clear database state to accelerate cutover.
5. Authenticate the dedicated Cursor worker, run preflight on the target host,
   then perform the controlled smoke. Start normal polling only after it passes.
6. Observe one new real investigation for findings, patch restrictions, checkpoint
   progression, usage availability, and backend publishing outcome.
7. Roll back by stopping Cursor completely and restoring the previous worker
   image/configuration with its preserved Codex auth volume. Keep the compatible
   backend/frontend. Accepted checkpoints and published PRs remain authoritative;
   rollback never reopens completed builds or recreates investigations.

## File change inventory

Paths below are relative to the repository root. Test filenames may be consolidated
where the existing suite already covers the behavior.

| Action | Files |
| --- | --- |
| Replace | `repair-worker/codex-runner.mjs` and `.test.mjs` with `cursor-runner.mjs` and `.test.mjs` |
| Replace | `repair-worker/codex-usage.mjs` and `.test.mjs` with `cursor-events.mjs` and `.test.mjs` |
| Add | `repair-worker/package.json`, `repair-worker/package-lock.json` for pinned schema validation |
| Add | `repair-worker/cursor-runtime.mjs` and `.test.mjs` for trusted configuration and testable preflight/isolation helpers |
| Modify | `repair-worker/worker.mjs`, `activity-log.mjs`, `activity-log.test.mjs`, `Dockerfile` |
| Modify | `docker-compose.repair-worker.yml`, `.env.repair-worker.example` |
| Modify | `shared/src/automation-repair-types.ts`, `backend/src/automation-repairs/dto/automation-repair-worker.dto.ts`, adjacent metadata validation tests |
| Modify text only | `backend/src/automation-repairs/automation-repairs.service.ts`, `frontend/src/components/test-runs/TestRunForm.tsx` |
| Modify narrowly | `frontend/src/lib/repair-usage.ts`, `.test.ts`, `frontend/src/components/test-runs/AutomatedRepairUsage.tsx` and its tests |
| Modify docs | `docs/automation-repair-worker.md`, `repair-worker/THIRD_PARTY.md` if runtime attribution changes |
| Add docs | `docs/2026-10-19-cursor-repair-worker-verification.md` with actual implementation results |
| Conditional | `repair-worker/seccomp.json` only for measured Cursor namespace requirements, preserving restricted operation |
| Conditional | `process-runner.mjs`/tests only if the verified transport requires an additional input mechanism; preserve process lifecycle semantics |

No changes are planned to database schemas, queue/trigger logic, build batching,
lease recovery policy, evidence APIs, repair eligibility, publisher implementation,
or unrelated skills and developer tooling. Run `graphify update .` after code
implementation, as required by the repository guide.

The existing root `implementation_plan.md` describes a separate folder-delete
task and is preserved. This task's plan is isolated in this directory.

## Decisions to resolve during implementation

| Decision | Default / completion requirement |
| --- | --- |
| Funded account and model | Composer 2.5 default approved by user; operator confirms account allowance; no automatic paid fallback |
| Authentication | Dedicated persisted account login; use a Cursor key only if required by the company setup |
| CLI version/install | Exact official release and repeatable installation proven in Linux; no invented version or update-disable flag |
| Sandbox mechanism | Native policy when verified for all relevant tools, with whole-process bubblewrap if required; no weaker fallback |
| Usage support | Verified public counters or explicit unknown; reporting remains functional without counters |

Expected implementation order: compatibility spike → runner/schema validation →
runtime/isolation → events/usage → narrow metadata/copy integration → targeted
tests and container verification → runbook and controlled cutover. Company login
and the local Docker cutover are complete; no production deployment was performed.

## Completion criteria

- New jobs execute Cursor CLI without invoking Codex or consuming Codex auth.
- Every preserved behavior above passes its existing or targeted regression check.
- Invalid output, broken isolation, or unavailable login cannot authorize a patch.
- Existing jobs, checkpoints, usage history, source references, and PR links remain
  readable and retain their original meaning.
- The deployment has a verified funded model, immutable CLI version, persistent
  auth, startup preflight, explicit unknown metrics, and documented rollback.
- The controlled smoke demonstrates one build investigation and the existing
  backend publication path without changing the meaning of “not validated.”

## Primary references

- [Cursor CLI parameters](https://cursor.com/docs/cli/reference/parameters): actual
  flags, model enumeration, sandbox commands; confirm against the pinned binary.
- [Headless CLI](https://cursor.com/docs/cli/headless): automation and local image
  paths; file modification behavior must be tested with restrictive policies.
- [Output format](https://cursor.com/docs/cli/reference/output-format): terminal
  result versus intermediate/duplicate events; no documented usage guarantee.
- [Authentication](https://cursor.com/docs/cli/reference/authentication): account
  login, printed-URL login, status, and Cursor-key alternative.
- [Sandbox configuration](https://cursor.com/docs/reference/sandbox) and
  [CLI configuration](https://cursor.com/docs/cli/reference/configuration): policy
  locations, precedence, permissions, and filesystem modes.
- [Installation](https://cursor.com/docs/cli/installation): installer and default
  auto-update behavior; repeatable image provisioning needs a verified pin.
- [Models and pricing](https://cursor.com/docs/models-and-pricing): account/plan
  funding and model charges; company coverage remains an operator confirmation.
- Existing contracts: `docs/automation-repair-worker.md` and
  `docs/superpowers/plans/2026-10-16-one-repair-investigation-per-build.md`.


## Implementation notes

The user approved implementation and Composer 2.5 as the default. The runtime pins
`2026.10.16-e3cb207` with inspected arm64/x64 archive hashes. Reports stay in memory
and are submitted through existing APIs; the wrapper does not write through an
agent-controlled report path. Mutable CLI settings are copied into private temp
storage while project permissions and sandbox policy are mounted read-only.
Docker's existing masked proc mount is reused for Cursor's nested user-namespace
setup; probes verify root-process environment and root paths remain inaccessible.
See `docs/2026-10-19-cursor-repair-worker-verification.md` for actual results and
remaining full application smoke checks. The user-authorized local deployment
stopped and removed the Codex daemon, retained its dormant rollback image and
auth volume, verified funded-account Composer 2.5 access and real isolated
diagnosis/patch/image reading, and started only the Cursor worker.
