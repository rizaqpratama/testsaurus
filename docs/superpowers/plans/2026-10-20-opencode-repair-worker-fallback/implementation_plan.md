# OpenCode repair worker with Composer primary and Gemini fallback

- Date: 20 October 2026
- Branch: `codex/codex-cli-repair-agent-design`
- Status: Implemented, verified and activated locally; see the verification record.
- Verification: [implementation results](../../../2026-10-20-opencode-repair-worker-verification.md).

## Objective and agreed direction

Run repair investigations through OpenCode by default. Use Cursor's
`composer-2.5` through a reviewed Cursor integration as the primary execution
path. Use Google's Gemini API only as an availability fallback. Testsaurus owns
the fallback decision, workspace restoration, report acceptance, and publishing
authorization.

Clarified requirement: OpenCode owns the agent loop, tool dispatch, shell/code
execution, file operations, permissions, and tool event reporting for every
provider. The new worker must not install or invoke Cursor CLI or delegate a turn
to a separate local Cursor SDK agent. Switching providers changes the reasoning
backend while retaining the same OpenCode tools and workspace policy.

This is a harness migration with a fixed provider preference. Task complexity,
classification confidence, and a rejected patch do not select another model.

```text
Testsaurus queue, evidence, leases, checkpoints, QA review, backend publisher
                              |
                    trusted worker orchestrator
                              |
             provider selection and bounded retry policy
                              |
          isolated OpenCode agent loop and tool execution
                    /                        \
       primary: Cursor integration     fallback: Google provider
          Cursor composer-2.5          Gemini 2.5 Flash-Lite
```

The Cursor provider must translate supported backend tool requests into OpenCode
host tools. Cursor's backend protocol is not a generic model API; verify that
translation and deny unsupported execution paths. A plugin that only wraps
Cursor's own local agent/tools does not meet this requirement.

## Current implementation and change boundaries

| Existing surface | Relevant behavior | Planned treatment |
| --- | --- | --- |
| `repair-worker/worker.mjs` | Imports Cursor directly, reads its key at startup, runs preflight, invokes `runCursor()` for diagnosis and repair | Call a harness-neutral execution boundary and the provider policy |
| `cursor-runner.mjs`, `cursor-events.mjs`, `cursor-usage.mjs` | Headless invocation, terminal parsing, local Ajv validation, partial token accounting | Replace runtime wiring with OpenCode equivalents; keep previous deployment image for rollback |
| `cursor-runtime.mjs` | Sanitized environment, whole-process bubblewrap, read-only diagnosis, native/shell isolation probes | Extract shared isolation and add verified OpenCode/bridge runtime setup |
| `build-runner.mjs` | Groups of at most 20, durable checkpoints, QA review before preparation | Preserve orchestration; carry execution metadata and phase provider selection |
| `process-runner.mjs`, `lease.mjs` | One process tree, bounded output, forced cancellation, lease fencing | Preserve; extend typed termination results and descendant tests as needed |
| Shared types and worker/build DTOs | Cursor/Codex runtime metadata and one usage aggregate per phase | Add explicit harness and per-execution provider records; retain legacy reads |
| Backend build usage aggregation | Stores checkpoint usage and combines batches | Deduplicate execution records and derive compatible aggregate totals |
| `repair-usage.ts`, `AutomatedRepairUsage.tsx` | Cursor/Codex labeling and model-specific cost estimates | Show actual provider executions and avoid pricing Gemini with another model's rates |
| Dockerfile, Compose, env template, runbook | Pinned Cursor runtime and one model credential | Pin the complete OpenCode integration stack and provision both credentials |

Existing invariants remain acceptance requirements: one investigation per build,
exact baseline provenance, independent case findings, read-only initial diagnosis,
QA-requested fix preparation, allowed patch paths under `src/` and `tests/`,
verified source references, lease recovery, and backend-only draft PR publishing.
The report continues to say validation was not run. This change does not add QA
execution, test API calls, workflow dispatch, or autonomous publishing.

## Configuration decisions

The first release uses deployment-level configuration in the private worker env
file. Project model pickers and backend BYOK model cards are outside this scope.

Proposed Testsaurus environment contract, not an OpenCode config example:

```dotenv
REPAIR_CURSOR_MODEL=composer-2.5
CURSOR_API_KEY=
REPAIR_GEMINI_FALLBACK_ENABLED=true
REPAIR_GEMINI_MODEL=gemini-2.5-flash-lite
GEMINI_API_KEY=
REPAIR_FALLBACK_MIN_REMAINING_MS=60000
```

- OpenCode is the sole execution harness in the new deployment. Provider
  selection never invokes Cursor CLI or a separate Cursor local agent. Rollback
  means deploying the previous known-good image, not silently changing harness.
- `composer-2.5` stays the primary default. No `auto`, fast variant, account model
  substitution, or hidden provider fallback is accepted.
- Gemini defaults to the pinned `gemini-2.5-flash-lite`; operators can override it with an exact verified model id.
  Do not invent a current model id or choose one silently. Verify model access,
  tool use, image input, schema output, and availability during the spike.
- Composer remains primary when images are unsupported (user decision, 20 October).
  Hide screenshot files for that route and persist an explicit limitation in each
  finding. Gemini receives images only after an availability-triggered fallback.
- Map `GEMINI_API_KEY` to the exact Google credential configuration supported by
  the pinned OpenCode version. Do not assume the backend's `GOOGLE_API_KEY` is
  inherited by this separate service.
- Both configured credentials are validated for syntax/configuration before
  claims. Explicitly invalid credentials or model ids fail readiness. Transient
  provider unavailability is distinct from broken configuration.
- Record a non-secret policy fingerprint and exact runtime versions per attempt.
  Configuration changes apply at a new worker attempt, never halfway through a
  running invocation. Recovered work records any policy change explicitly.

Exact OpenCode, plugin, and provider package versions are outputs of the
compatibility spike. Pin them together in the image and lockfile;
do not ship floating `latest` dependencies or runtime plugin installation.

## Fallback state machine

"Phase" means diagnosis or fix preparation for a worker attempt. Each phase may
contain several batch invocations. Start a new phase with Composer. Once Gemini
is selected, keep it for the remaining invocations in that phase. A subsequent
phase starts with Composer again. Persist the phase's selection after a switch
so recovery does not repeatedly hit an unavailable primary.

| Observed condition | Action |
| --- | --- |
| Valid primary result | Accept only after existing schema and domain gates |
| Explicit primary quota exhaustion | Switch to Gemini without a primary retry |
| Primary rate limit | Honor Retry-After up to 15 seconds if the remaining budget permits one retry; otherwise switch |
| Retryable primary connection failure, provider 5xx, or provider request timeout | One primary retry after a short bounded delay, then Gemini |
| Trusted primary time-slice expiry while active and fallback time remains | Use the reserve for Gemini; do not retry primary again |
| Invalid key, denied account/model access, unknown model, unsupported model capability | Configuration error; do not switch automatically |
| Invalid JSON/schema, missing case outcome, refused answer, context overflow, uncertain diagnosis | Existing validation/blocking failure; do not switch |
| Disallowed edit, changed files during diagnosis, secret in output, broken isolation | Reject; do not switch |
| Lease loss, opt-out/cancellation, shutdown, total deadline, generic unknown process failure | Stop; do not switch |
| Gemini failure | Stop with a provider-specific reason; no switch back or third provider |

Classify failures using typed provider responses or a reviewed adapter mapping
from observed bridge errors. Never scan arbitrary model text for words such as
"quota" or "timeout" to authorize fallback. Distinguish provider timeout from
worker deadline and user/lease cancellation in the process result contract.

Testsaurus permits at most two primary invocations and one Gemini invocation for
one logical batch call. All share one absolute call deadline bounded by the
existing build deadline. Reserve at least 60 seconds for Gemini; bound primary
execution so it cannot spend the entire call budget before fallback is possible.
When too little time remains, stop rather than reset the deadline. If the entire
call budget is below the fallback reserve, attempt the primary only and report
that fallback could not be budgeted.

Inspect and disable or tightly bound OpenCode/bridge internal retries, auxiliary
model calls, and schema-output retries. They count within the same deadline and
must not multiply an outer retry loop. If a chosen integration cannot expose
retry behavior sufficiently, record that as a compatibility blocker.

Startup uses the same configuration-versus-availability distinction. If Composer
is transiently unavailable and Gemini is verified usable, advertise degraded
readiness and enter Gemini for the affected phase under this policy. Invalid
primary configuration does not silently become a permanent Gemini deployment.
If neither route is usable, do not claim jobs.

## Workspace, session, and credential handling

Before every logical agent call, save a trusted pre-call checkpoint consisting
of the baseline SHA and the accepted cumulative patch, with its checksum. Never
derive a trusted checkpoint from the output of a failed call.

Before retrying or switching providers:

1. Fence on the current lease and remaining absolute deadline.
2. Stop and reap OpenCode and every tool subprocess or provider helper.
3. Persist the failed execution outcome and whatever usage was actually observed.
4. Discard the candidate workspace, including untracked files, partial edits,
   temporary evidence, provider settings, and session state.
5. Recreate it from the trusted pre-call checkpoint. Preserve accepted earlier
   batches; do not reset the entire build to an unpatched baseline during repair.
6. Reprepare the same evidence and start a new isolated session with the original
   prompt, schema, and validated inputs. Do not import a failed provider's private
   transcript or unvalidated findings.

Each session is local to a job, phase, batch, and execution. No shared OpenCode
daemon, cross-job session reuse, remote dashboard, cloud-agent delegation, or
forwarded host MCP/skills is required for this release. Prefer a headless CLI
child with JSON events. Use a per-invocation local SDK server only if the pinned
integration needs it; its lifetime, socket, cancellation, and credentials remain
inside the same isolation boundary. Here SDK means OpenCode's SDK/server API,
not a separate Cursor local agent.

OpenCode supplies shell/code execution, source search, file reads and edits for
both providers. Enable tools according to the phase: diagnosis retains its
read-only investigation policy, while preparation uses the permitted repair
tools. Providing shell capability does not automatically provision QA endpoints,
test data or credentials, or make a generated patch validated. Adding actual QA
scenario reproduction remains a separate change to the existing product flow.

Generalize the existing bubblewrap boundary around the entire invocation. Native
file tools and subprocess tools must both be covered. Diagnosis mounts source
read-only; repair accepts only allowed diffs after completion. Managed config,
dependencies, and binaries are immutable. Writable scratch/config/data storage is
ephemeral and outside accepted source paths.

Suppress repository-controlled executable configuration before OpenCode starts:
`.opencode/`, `opencode.json`, `opencode.jsonc`, discovered ancestor config, repo
plugins, MCP setup, `.env` autoload, and existing Cursor/Claude/Codex agent config.
Disable automatic skills, hooks, formatters/LSP execution, sharing, model warming,
title generation, and implicit model calls where applicable. Keep source guidance
as untrusted evidence rather than permission to load executable integrations.

Pass only the selected provider credential into a fresh process environment.
Never pass worker/backend or GitHub credentials to the OpenCode agent/provider. Secrets
must not appear in argv, prompts, workspace config, public reports, or logs; redact
both keys in trusted logging regardless of the active provider. Agent-owned shell
tools may inherit the active model key, as in the existing design; this proposal
does not claim to isolate that key from the agent process. General Internet
egress and exfiltration prevention require a separately verified boundary.

## Execution contract and durable accounting

Introduce a small internal contract; do not build a general plugin marketplace:

```ts
executeAgent({
  harness, provider, model, phase, workspace, prompt, schema, images,
  deadline, signal, onEvent, onUsage,
}) => {
  structured, sessionId, requestedModel, resolvedModel,
  usage, accounting, exitCode, failure,
}
```

Local Ajv validation, domain parsing, source-reference checks, patch checks, and
secret rejection stay outside the harness. A process exit code of zero is not
proof that a valid report or safe patch was produced.

Keep legacy `agentProvider`, `cursorVersion`, `codexVersion`, session fields, and
historical usage readable. Add `harness`, OpenCode version, reviewed bridge name
and version, and the configured primary/fallback routes to runtime metadata.
Record the actual provider/model for each execution rather than writing
`agentProvider: opencode` and losing the distinction.

Each bounded execution record contains an idempotency key, job attempt, phase,
batch, sequence, provider, requested/resolved model, session id if available,
start/end time, status, normalized failure/switch reason, and measured usage or
explicit unknown. Schema retries/auxiliary calls must be included or declared
unmeasured. No raw prompt, model transcript, tool arguments, or secret is persisted
in this ledger; detailed traces retain the existing opt-in Docker-log-only policy.

Persist a started record before invoking a provider and finish it before a retry
or fallback. Add a narrow lease-fenced, idempotent execution-record endpoint so
failed primary usage survives even if Gemini subsequently fails or the worker
restarts. Use the existing attempt/result JSON and build checkpoint JSON where
practical; verify their SQL types and payload bounds before concluding that no
database migration is needed. Recovered started records become interrupted with
unknown usage; do not report fabricated zero or invoice-complete totals.

Checkpoints reference accepted execution ids. Backend aggregation counts each id
once, keeps actual provider breakdowns, and derives the existing phase totals for
older consumers. A lost checkpoint response or duplicate submission must not
double-count tokens. Known counters from rejected/failed executions remain costs
of work performed; they do not authorize report acceptance. Unknown measurements
make totals explicitly incomplete.

Add an authenticated worker capabilities response checked before queue claims.
The OpenCode worker requires execution-record/fallback support; an older backend
must not receive silently stripped fields and then lose the accounting. Retain
the existing build protocol and legacy worker routes; deploy backend support
before the new worker. Bound ledger size from configured batch and invocation
limits, validate every record, and reject stale leases.

## Implementation sequence

### 1. Prove compatibility in a disposable container

Candidate: `cursor-opencode-provider` from `oakimov/cursor-opencode-provider`,
subject to source review and container verification. Its README describes a
direct Cursor protocol provider that maps requests to OpenCode host tools.
This is a community implementation, not a verified official Composer model API.
Test its supported OpenCode major versions and select one exact compatible
release set rather than mixing v1 and v2 config or API assumptions.

The earlier candidate `@stablekernel/opencode-cursor` uses Cursor's local SDK
agent and its own tools; exclude that execution path because it does not meet
the clarified requirement that OpenCode execute tools for all providers.

Deliver a short compatibility report with exact pins and redacted fixtures for:
Composer API-key authentication and exact model selection; Gemini key/model access;
source reads, image reads, read-only diagnosis, permitted edits; final structured
report extraction; requested versus confirmed model; token semantics; quota,
rate-limit, auth and transient error shapes; retry controls; cancellation; and
OpenCode/bridge persistence/config discovery behavior.

Prove every shell/read/edit request executes through OpenCode's advertised host
tool catalog and permission path. Assert no Cursor CLI binary is installed or
invoked and no Cursor local SDK agent is started. Prove the provider cannot
execute an unadvertised native tool or bypass a denied OpenCode permission.
Verify code execution with a harmless local fixture through both providers.
Prove repository config and native protocol variants cannot replace managed
policy. OpenCode structured-output support is a candidate convenience, not a
guarantee that a Cursor-backed route supports it. Inspect usage semantics: the
candidate documents synthetic context counters as well as raw provider counters;
do not treat context occupancy as billable tokens.

Exit gate: both providers produce acceptable reports with the same isolation and
cancellation contract. If the bridge cannot meet the boundary, document the exact
blocker and revisit the integration; do not weaken isolation or silently replace
the requested architecture with independent Cursor/Gemini harnesses.

### 2. Add backward-compatible shared/backend execution contracts

Update shared types, worker/build DTOs, capability response, lease-fenced execution
record writes, checkpoint references, aggregation, and attempt serialization.
Add tests for duplicate writes, lease loss, interrupted calls, mixed providers,
unknown usage, invalid records, and historical Cursor/Codex data. No queue, case
eligibility, publication marker, or permission semantics change.

### 3. Extract the execution boundary and implement OpenCode runtime

Create focused modules such as `agent-runner.mjs`, `agent-runtime.mjs`,
`opencode-runner.mjs`, `opencode-runtime.mjs`, and `opencode-events.mjs`. Remove
direct Cursor execution from the new runtime image and worker wiring. Keep
the previous pinned image as the deployment rollback. Keep `worker.mjs` responsible for
domain orchestration. Normalize reports, model ids, event streams, provider
errors, accounting, and process termination without losing provenance.

Build the pinned integration and all runtime dependencies into the image. Rework
allowlisted mounts and managed config for both providers. Add account-free
isolation probes and the same preflight for each execution route.

### 4. Implement fallback, restoration, and recovery

Add `provider-policy.mjs` with the decision table, absolute deadline allocation,
single primary retry, one fallback, phase stickiness, and explicit no-fallback
conditions. Integrate trusted pre-call restoration and evidence preparation before
every retry. Thread execution ids and selection state through build/legacy flows.
Ensure lease loss, opt-out, shutdown, and deadline always win over pending fallback.

### 5. Integrate usage, events, and existing UI

Emit sanitized provider-switch events visible in existing job/attempt history.
Update activity/trace handling for both providers without persisting raw logs.
Update `frontend/src/lib/repair-usage.ts`, its tests, and
`frontend/src/components/test-runs/AutomatedRepairUsage.tsx` plus tests to show
provider-specific rows and incomplete measurements. Keep existing historical
records readable. Gemini and unverified bridge accounting remain unpriced unless
exact current rates and counter semantics are independently verified; never use
the legacy generic OpenAI rate fallback for these new records.

Use `DESIGN.md` and existing tokens for any UI edits. No new settings page is
needed; a switch reason such as "Cursor unavailable; continued with Gemini" fits
the existing attempt/history surfaces.

### 6. Package, verify, document, and stage rollout

Update Dockerfile, lockfiles, Compose, `.env.repair-worker.example`,
`check-container.sh`, third-party/license records, and `docs/automation-repair-worker.md`.
Document exact pins, both model credentials, readiness/degraded states, failure
policy, accounting limits, rotation, and rollback. Keep real env values private.

Deploy compatible backend/UI first, then a disposable OpenCode worker for a
controlled smoke. Verify healthy Composer, forced transient failure to Gemini,
both-provider failure, interruption/recovery, screenshot evidence, and a
QA-requested draft PR. No fallback-generated output skips the existing QA request
or backend publisher. Make OpenCode the deployment default only after the gates
pass. Keep a known-good previous direct-Cursor image for deployment rollback;
run one queue consumer during cutover and preserve durable checkpoints.

## Verification matrix and completion criteria

| Area | Required evidence |
| --- | --- |
| Happy path | Composer confirmed as `composer-2.5`; Gemini never invoked |
| Harness ownership | Both routes execute code/read/edit via OpenCode tools and permission checks; no Cursor CLI/local SDK agent in the new runtime |
| Fallback policy | Quota switches immediately; transient/rate-limit follows bounded policy; Gemini attempted at most once |
| No-fallback cases | Auth/model errors, invalid report, unsafe edits, context errors, cancellation, and lease loss never invoke Gemini |
| Deadline | Retry delays, internal retries, cleanup, and fallback fit one call/build deadline; primary leaves the configured reserve |
| Workspace | Failed calls cannot leak edits to retry/fallback; previously accepted batches survive restoration; untracked files disappear |
| Isolation | Native and shell writes denied in diagnosis; outside access/config changes and worker credentials inaccessible for both providers |
| Provider config | Repo OpenCode/bridge plugins, ancestor config, `.env`, MCP, skills and hooks cannot change execution policy |
| Reports/evidence | Exact case ids/outcomes, schema/domain checks, source references, screenshots, limitations, and secret rejection work on both routes |
| Cancellation | SIGTERM, timeout, lease loss, and opt-out reap OpenCode and all tool subprocesses before further work |
| Recovery/accounting | Failed-primary usage retained; duplicate writes/checkpoints deduplicated; interrupted usage unknown; sticky provider restored |
| Compatibility | Legacy job protocols and Cursor/Codex history readable; new worker rejects unsupported backend before claiming |
| Product flow | Investigation remains read-only; fix preparation requires QA; one report/PR per build; validation remains `not_run` |
| Rollback | Direct Cursor path can resume remaining durable work without replaying completed groups or publishing twice |

Run targeted worker tests with `npm --prefix repair-worker test`. Run affected
backend Vitest suites for repair DTOs, build/checkpoint usage, worker routes,
leases/recovery and publication gates. Run frontend usage/detail suites, shared
build and the repository typecheck. Run the hardened account-free container probe,
then the controlled credentialed smoke; record actual results rather than
treating the proposed tests as passed. Run `graphify update .` after code changes.

## Resolved choices and evidence gates

- Exact Gemini model: `gemini-2.5-flash-lite`, the cheapest compatible stable model; live source/tool/image/report checks passed.
- Resolved pins: OpenCode 1.19.3, Cursor protocol provider 0.8.3, Google SDK 3.0.73.
- Resolved invocation: headless OpenCode CLI with JSON events; no shared SDK server.
- Resolved persistence: existing JSONB metadata/state, bounded records; no migration.

Controlled Composer and Gemini fixtures, typed fallback/workspace restoration,
PostgreSQL persistence/publication gates, and final readiness passed. The local
Compose daemon now uses OpenCode; its previous image and work volume remain
available for rollback. See the verification record for actual results and limits.

## Primary references checked on 20 October 2026

- [OpenCode CLI](https://opencode.ai/docs/cli/): headless runs, JSON events, model
  selection, and configuration/credential discovery. Match commands to the pin.
- [OpenCode SDK](https://opencode.ai/docs/sdk/): schema output is documented; test
  it through the selected Cursor integration rather than assuming parity.
- [OpenCode provider configuration](https://opencode.ai/v2/docs/providers): native
  Google runtime and package options; documented timeout retries require review.
- [OpenCode config](https://opencode.ai/v2/docs/config): v2 config discovery,
  managed settings, and optional background features; v1 has different shapes.
- [Cursor protocol provider README](https://github.com/oakimov/cursor-opencode-provider):
  candidate community provider, API-key authentication, OpenCode host tool mapping,
  retry controls, and synthetic-versus-raw usage counter distinctions.
- [Earlier Cursor SDK integration README](https://github.com/stablekernel/opencode-cursor):
  excluded approach because its local Cursor agent executes its own tools.
- [Cursor CLI authentication](https://docs.cursor.com/en/cli/reference/authentication):
  existing direct-Cursor key path retained for rollback.

References establish candidate capabilities, not verified deployment support.
