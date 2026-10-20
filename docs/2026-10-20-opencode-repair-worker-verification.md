# OpenCode repair worker verification — 20 October 2026

Implemented and activated locally on `codex/codex-cli-repair-agent-design`.
The local Docker worker now uses OpenCode with Cursor `composer-2.5` primary
and Google `gemini-2.5-flash-lite` as availability fallback. Both private keys
and the running local backend passed readiness; no keys appear in this report.

## Implemented

- OpenCode owns every provider's tool execution. The new image contains neither
  Cursor CLI nor a separate Cursor SDK agent execution path.
- Composer `composer-2.5` is primary; Google Gemini is the sole availability
  fallback. A phase stays on Gemini after switching. Retries/switches share one
  deadline and restore the trusted pre-call workspace, including earlier accepted
  fixes and evidence, before another invocation.
- Typed provider failures control bounded retry/fallback. Invalid reports,
  unsafe edits, cancellation and total deadline expiry cannot start another model.
  A known primary time-slice expiry may use reserved fallback time.
- Lease-fenced, idempotent execution records retain failed-call usage and provider
  selection. Checkpoints link to the finished execution for their phase/group.
  Existing JSONB columns accommodate the bounded data; no migration is required.
- Usage UI counts execution ids once, excludes duplicate checkpoint totals, and
  keeps unknown Google pricing unavailable. Historical CLI/Codex rows retain
  their original interpretation. Raw diagnostics remain opt-in Docker logs.
- Read-only diagnosis, case eligibility, allowed patch paths, QA approval,
  backend-only publishing and `validation: not_run` retain their meaning.
- Per the user's choice, Composer remains primary when its catalog reports no
  image support. Its screenshots are hidden behind an empty read-only mount;
  each finding receives a trusted limitation stating that screenshots were not
  inspected. Google can receive the original images after availability fallback.

Gemini 2.5 Flash-Lite was listed by the configured key and verified with live
tools/images. It is the cheapest compatible stable model at verification time:
$0.10 per million text/image input tokens and $0.40 per million output tokens
at [Google's standard API rates](https://ai.google.dev/gemini-api/docs/pricing#gemini-2.5-flash-lite).
The default is pinned rather than following a changing `latest` alias; an exact
`REPAIR_GEMINI_MODEL` override remains supported. Dashboard dollar estimates
remain unavailable for bridge/Google usage; these list prices are not an invoice.

## Runtime pins

| Component | Version |
| --- | --- |
| OpenCode | `1.19.3` |
| Community Cursor protocol provider | `cursor-opencode-provider@0.8.3` |
| Google AI SDK | `@ai-sdk/google@3.0.73` |
| AI SDK provider interface | `@ai-sdk/provider@3.0.16` |
| OpenCode plugin interface | `@opencode-ai/plugin@1.19.3` |
| Observed container Node | `v24.21.0` |

The lockfile pins platform binaries and dependencies with integrity hashes.
Lifecycle scripts/auto-updates are disabled. Both provider configurations started
with preinstalled dependencies and no network. Live provider checks used the
same hardened runtime and disposable workspaces.

The Cursor provider maps its backend protocol requests to OpenCode host tools.
Its internal retry budget is capped at one; normalized errors prevent OpenCode
from adding another retry loop. The wrapper preserves backpressure/cancellation
at held tool handoffs. Cursor's synthetic OpenCode context counters are ignored;
the adapter records raw TurnEnded counters instead, with partial coverage.

## Results

| Check | Result |
| --- | --- |
| Worker suite | 115 passed |
| Backend repair suites | 196 passed, including 19 PostgreSQL tests in isolated schemas/rolled-back temporary tables |
| Frontend usage/detail suites | 41 passed |
| Shared build | Passed |
| Backend/frontend/shared typechecks | Passed |
| Whole-repo typecheck | MCP compiler exhausted its default heap; a larger-heap retry did not finish within five minutes and was stopped |
| Hardened filesystem/tool-network/credential probes | Passed |
| Timeout cancellation of resistant agent and detached child | Passed after the fix below |
| Live Composer source reads, shell commands, native file write | Passed through OpenCode tools; output fixture checked on disk |
| Schema report extraction/raw provider counters | Passed |
| Primary screenshot limitation | Passed live: Composer used text/tools and reported `image=unreadable`; hidden-file mount and mandatory per-finding limitations also tested |
| Live rate-limit classification | Correctly reported `rate_limit` without a host retry loop |
| Live Gemini source/shell/native write/screenshot/report | Passed; neutral-name image color verified and edited file checked on disk |
| Controlled fallback | Injected typed primary quota failure, restored partial edit, then completed a live Gemini source/shell/image/report call; retained both execution records |
| Backend execution persistence | PostgreSQL round trip passed for failed primary, fallback selection, completed Google call, idempotency and lease rejection |
| QA-requested draft-PR flow | Passed PostgreSQL/unit tests with mocked publishing; no external PR created |
| Final readiness and local cutover | Passed; OpenCode daemon running with zero restarts at verification |

Tests cover malformed/duplicate/truncated/Unicode reports, secret rejection,
zero-exit errors, unknown usage, failed-primary accounting, retry/deadline limits,
lease loss, workspace restoration, recovery selection, execution idempotency,
checkpoint provenance and the worker-token guard.

Earlier Gemini probes included empty/invalid reports and a failed edit of a
missing file. The worker rejected those results. The explicit fixture write/read
check subsequently passed. Invalid reports still do not authorize provider
fallback or an accepted patch.

## Cancellation fix

An earlier hardened smoke exceeded its timeout. The existing trusted wrapper
lacked `CAP_KILL` after switching the child to UID 10001, so its signals were
denied. Updated Compose/check profiles grant KILL only to the trusted wrapper.
Startup now proves a resistant agent and detached child cannot survive timeout.
The agent still has zero effective capabilities. No privileged mode, SYS_ADMIN
or unconfined seccomp was added.

Tool commands run in a network namespace with provider auth removed. OpenCode's
model process retains the access it needs. Managed config is a read-only file
mount inside writable scratch; both config paths and source restrictions are
probed. Repository config, external skills/MCP, hidden model tasks, alternate
agents, LSP and formatters are disabled.

An additional repeated-shell probe reproduced intermittent nested Bubblewrap
PID lookup failures with Docker's inherited masked `/proc`. Tool shells now use
util-linux `unshare --user --map-current-user --net`; their mapped non-root UID
has zero effective capabilities on exec. Startup tests repeated/concurrent shells
in both phases, no external interfaces, no provider auth, and screenshot masking.

## Local activation and rollback

The compatible backend is running on local port 3001. The Compose service
`testsaurus-repair-worker-repair-worker-1` completed readiness and is polling
normally with OpenCode. Its image is
`sha256:77be6b566080b8dd320fc156f331d3990efe8c4359d59472ed5c165c4e57c501`.
Inspection confirmed no Cursor CLI installation and no `@cursor/sdk` package.
Frontend usage/detail tests and typechecking passed; no remote deployment or
real QA reproduction was performed.

The drained old worker image is retained as
`testsaurus-repair-worker:cursor-pre-opencode-20261020`
(`sha256:1e05a7c988aa36646955b19e3540fd5a83c92f323ae5ea4a095d12d034024dc0`).
The existing work volume and older rollback images were preserved. To roll back,
drain/stop the new service, retag that saved image to the Compose service image
`testsaurus-repair-worker-repair-worker:latest`, and start with `--no-build`.
Keep the compatible backend/UI in place; legacy attempt handling remains supported.

See [the implementation checklist](superpowers/plans/2026-10-20-opencode-repair-worker-fallback/task.md)
and [operator runbook](automation-repair-worker.md).
