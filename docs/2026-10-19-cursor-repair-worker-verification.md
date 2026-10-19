# Cursor repair worker verification — 19 October 2026

Follow-up: [API key and manual PR verification](2026-10-19-cursor-key-manual-pr-verification.md) records the subsequent local changes and pending key cutover.

## Implemented boundary

The repair worker now invokes Cursor CLI with Composer 2.5 (`composer-2.5`) by
default for classification and patch preparation. The queue, protocol v2, build
batching, checkpoints, lease/recovery logic, eligibility rules, evidence APIs,
patch policy, and backend publisher retain their existing behavior. Type/DTO
changes are additive runtime metadata; backend service edits are wording only.
Historical Codex attempts and usage are retained.

The CLI is pinned to `2026.10.16-e3cb207`. Both official Linux release archives
were downloaded and their SHA-256 values recorded in
`repair-worker/cursor-checksums.txt`. The image verifies that pin and disables
auto-update with the pinned release's supported `--disable-auto-update` option.
No CLI binary, credential, or account session is committed to the repository.

## Checks performed

| Check | Result |
| --- | --- |
| Existing worker baseline before migration | 32 tests passed |
| Final worker suite | 48 tests passed |
| Backend repair module suite | 135 passed; 16 PostgreSQL tests skipped by their existing `REPAIR_TEST_DATABASE_URL` gate |
| Frontend usage, report lab, and handoff suites | 27 tests passed |
| Backend, frontend, and shared TypeScript checks | Passed |
| Repository-wide typecheck | Reached unrelated MCP workspace, then Node exhausted its default 2-GB heap; an 8-GB retry was stopped after approximately 3 minutes without completion |
| Docker image build, Linux arm64 | Passed, including checksum and installed CLI version checks |
| Compose interpolation/config validation | Passed with example configuration and dummy required tokens |
| Whole-process and nested Cursor sandbox checks | Passed with read-only root, existing seccomp profile, dropped capabilities, and the existing five wrapper capabilities |
| Unauthenticated full runtime preflight | Correctly failed before queue claiming with an actionable login message |
| Worker-local dependency audit | Zero reported vulnerabilities for the pinned lockfile |
| `graphify update .` | Completed (AST-only) |

Worker tests include strict schema/semantic rejection, complete per-case IDs,
nonzero/invalid/duplicate/missing terminal output, split UTF-8 and oversized prompt
events, report extraction beyond diagnostic truncation, absent usage, redacted
bounded tool activity, cancellation, lease fencing, source references, baseline
diagnosis, and cumulative build recovery. Frontend tests retain historical cost
calculations and explicitly show unavailable Cursor usage/cost without GPT
reference pricing.

Commands used for the principal suites:

```sh
node --test repair-worker/*.test.mjs
npm run test:backend -- src/automation-repairs
npm run test:frontend -- src/components/test-runs/AutomatedRepairUsage.test.tsx src/lib/repair-usage.test.ts src/components/test-runs/AutomatedRepairLab.test.tsx src/lib/repair-handoff.test.ts
npm run typecheck --workspace=backend
npm run typecheck --workspace=frontend
npm run typecheck --workspace=shared
docker build -f repair-worker/Dockerfile -t testsaurus-repair-worker:cursor-2026.10.16 .
sh repair-worker/check-container.sh
```

Host worker tests used Node 24.22.0. The pinned container base supplied Node
24.21.0. The initial test image was separate from the deployed worker image.
The subsequent user-authorized local deployment is recorded below.

## Runtime findings incorporated

- Official model documentation identifies Composer 2.5 as `composer-2.5`. A
  configurable override is checked against the authenticated model list before
  claims; there is no automatic fallback.
- The real CLI's `status --format json` returns exit zero even when it says
  `isAuthenticated: false`. Preflight checks that field explicitly.
- Piped stdin is supported by the pinned headless implementation. Failure
  evidence and schemas stay off argv. The unauthenticated print command correctly
  rejected inference; no successful model response was fabricated during testing.
- The CLI updates model/session configuration and generates shell sandbox policy
  files. Those files need writable ephemeral storage. The wrapper bootstraps
  CLI-managed settings under private `/tmp`, while project `cli.json` permissions
  and `sandbox.json` are mounted read-only at the candidate's `.cursor` directory.
  Only the selected team ID is copied from persisted login settings.
- The outer Bubblewrap process covers native filesystem tools and shell commands.
  Docker's masked proc mount must be reused for nested UID-map writes. Probes
  verify that the unprivileged agent cannot read the root wrapper's environment
  or escape through its proc root. The seccomp profile was not weakened.
- Direct Node filesystem writes and the actual Cursor nested shell sandbox both
  deny triage writes, permit repair writes, reject writes outside the candidate,
  and reject modification of trusted project policy. Children have no effective
  capabilities; worker/clone credentials are absent from their environment.
- The pinned `sandbox run` command can return success despite an inner command
  error. Preflight requires a success marker emitted by the probe script itself,
  in addition to checking the CLI exit status.
- Public terminal output can include optional usage fields, but the inspected
  implementation does not establish complete per-call/subagent accounting. The
  worker intentionally records unknown phase usage rather than treating a final
  turn's counters as the whole investigation. It does not scrape private session
  files or fabricate model/cost data.
- Reports remain in memory and pass full JSON Schema plus existing semantic
  validation. No trusted wrapper write follows an agent-controlled report path.
- Authenticated inference revealed that terminal `result` concatenates progress
  commentary and final text. The collector accepts the final complete assistant
  message only when it follows the last tool call and exactly matches the
  successful terminal's suffix. It still requires one successful terminal,
  bounded output, full schema validation, and existing semantic checks. Tests
  reject missing/error terminals and stale or unconfirmed assistant messages.

## Local deployment authorized by the user

The user selected Docker on this Mac and confirmed this branch is not live.
The local backend/frontend were rebuilt or started with additive metadata support;
the existing host PostgreSQL and object storage remain in use. No production
deployment was requested or performed.

The old Codex container was stopped and removed after confirming no active repair
jobs. Its image is retained as
`testsaurus-repair-worker:codex-rollback-2026-10-19`, with the old auth volume
preserved and unmounted. The normal Compose image now contains Cursor; the image
does not contain a Codex executable. Private worker environment settings select
`composer-2.5` and the pinned Cursor version, without changing worker/clone tokens.

The user completed company-account browser sign-in. Authenticated runtime
preflight verified the session, exact Composer 2.5 model availability, pinned CLI
version, and both sandbox layers using the real Compose configuration. Cursor
auth/settings are persisted in dedicated Docker volumes. Credentials are not
recorded here.

A disposable filesystem fixture passed real Composer diagnosis, screenshot
reading, and bounded patch preparation with test assertions unchanged. It did not create Testsaurus jobs,
dispatch QA workflows, commit source, or publish a PR. The full application path
through a new failed-build investigation and backend draft PR publication remains
to be exercised separately; the existing regression suites cover those gates.

The Cursor daemon is running as `testsaurus-repair-worker-repair-worker-1`, image
`sha256:39ef57621a396453595375aaf1d1941c11b3fc4857d714660963114ea87e2d2e`,
with model `composer-2.5` and no Codex auth mount. Startup completed its runtime
preflight. The backend recorded fresh polling heartbeats from its new worker ID;
the container had zero restarts and no loop errors at verification time. No
Codex worker container is running.
