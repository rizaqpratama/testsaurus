# Cursor API key and manual PR verification — 19 October 2026

Historical verification record: the unpublished repair migration sequence mentioned below was consolidated on 20 October 2026. See the current [deployment guide](./automation-repair-worker.md#platform-publishing-identity) for first-deployment and existing-local-database prerequisites.

## Implemented behavior

The worker reads `CURSOR_API_KEY` from the private `.env.repair-worker` through
Compose, supplies it to Cursor via a sanitized spawn environment, and retains
Composer 2.5 (`composer-2.5`) and the pinned CLI. Browser auth/settings volumes
are absent from the new Compose definition; missing or invalid keys fail before
queue claims. The exclusive lock now lives on the trusted work volume. Neither
Git nor Docker build contexts include the local `.secrets/` directory. The private environment file is also excluded. Exact
key values and Cursor token patterns are redacted or rejected in diagnostics,
reports, and patches. The CLI necessarily receives its own key; application,
worker, and clone credentials remain outside its environment.

Completed eligible repairs now remain `patch_ready` with publication `off` for
both build and legacy protocol completion. Repair Lab shows **Ready for review**
and **Create draft PR**, with the existing permission/eligibility/configuration
checks. Clicking the existing scoped publish endpoint records
`publicationRequestedAt` and queues one draft PR; report loading or refresh never
queues publication. The backend publisher requires this request marker, retains
lease and base-SHA checks, and reuses existing commits/branches/PRs on retries.
No prepared changes means no PR action. QA validation remains `not_run`.

At the time of this verification, the former migration
`RequireManualRepairPublication1791920000000` added the request marker and reset
old unpublished automatic queue entries to `off`, preserving saved patches,
publication commits, and existing published PRs. Its schema change is now part
of the consolidated first-deployment migration; the class and legacy reset are removed.

## Validation

| Check | Result |
| --- | --- |
| Worker suite | 52 passed |
| Backend repair suite with PostgreSQL enabled | 156 passed; none skipped |
| Frontend repair detail/lab, handoff, and usage suites | 37 passed |
| Backend, frontend, shared typechecks | Passed |
| Shared and backend builds | Passed |
| `graphify update .` and `git diff --check` | Passed |
| Linux arm64 Docker build | Passed |
| Whole-process and actual Cursor nested sandbox probes | Passed with unchanged Docker hardening |
| Empty API key runtime check | Rejected before claims with an actionable `.env.repair-worker` error |
| Invalid API key runtime check | Rejected by authenticated remote model lookup with memory credentials; no browser fallback |
| Real API key runtime preflight | Passed: pinned version, Composer 2.5, and both isolation layers |
| Migration behavior in PostgreSQL temporary tables | Published PRs and saved patches retained; old automatic entries wait for a new click; rollback does not restore the queue |
| Real PostgreSQL cumulative repair fixture | Patch retained with publication off; publisher did nothing before explicit request; endpoint persisted marker and queued work; fake credentials stopped publication before any external GitHub call |
| UI interaction tests | No publication during load/refresh; explicit click queues once; pending/error/permission/no-change states covered |

Tests using PostgreSQL create isolated schemas or temporary tables and clean them
up. The synthetic publisher test may log fixture job IDs, but does not modify
real jobs or call GitHub. No real PR was created as part of this rollout.

## Local deployment and remaining input

Before restart, no repair or publication was active and no publication was
pending. The old worker was paused, the backend rebuilt and restarted, and the
migration applied successfully to the local database. Health checks passed and
the existing frontend dev server serves the updated UI. Real job 14 remains
`triaged`, publication `off`, no request timestamp, and no PR URL.

The user initially requested an empty secret file, then selected the simpler
`CURSOR_API_KEY` entry in `.env.repair-worker`. The private file now has that
entry and mode 600; the example contains an empty placeholder. The unused empty
secret file was removed, and Compose secret declarations/mounts were removed.
No private environment contents were printed. The user subsequently saved the
API key, and authenticated model access plus both sandbox preflights passed.
Live API-key inference and daemon cutover subsequently passed.

The earlier browser-authenticated Cursor image remains retained as
`testsaurus-repair-worker:browser-auth-2026-10-19`, with old auth volumes preserved
but unmounted. After the real API-key smoke passed and no active repair or
publication was found, Compose recreated the worker using the new image.

The running container `testsaurus-repair-worker-repair-worker-1` now uses image
`sha256:f5a12337ed4bfa91154b1274df8e4e4c9c814bfe52240ba9e33ac76171bcf974`.
Its startup log confirms model `composer-2.5` and API key authentication. It has
zero restarts and only `/work` as its persistent mount, without browser or Codex
auth mounts. Fresh backend heartbeats were recorded for
`repair-worker-b9f709a5-e6cf-4945-90a3-2b89f377042e`. No browser-login or Codex
daemon remains running.

The disposable model fixture passed read-only diagnosis, actual screenshot-tool
reading, and a source edit with test assertions preserved. The fixture was
removed afterward. It created no Testsaurus job, QA workflow, commit, or PR.

Automatic PR publication is already disabled locally, alongside the completed authentication cutover. The backend processes only explicit user PR
requests. No production/VPS deployment was performed.

## API-key preflight compatibility finding

The initial API-key preflight incorrectly reused the browser-session status
check. Inspection of the pinned CLI found that `status --format json` reads
saved access/refresh tokens and ignores `CURSOR_API_KEY`; a valid key therefore
reports "Not logged in" when browser volumes are absent. The worker now checks
key authentication via `--list-models`, which exchanges the key and performs a
remote authenticated model request. It requires exit zero and the exact model
identifier. A rejected key fails before any sandbox or queue claim. A regression
test verifies that a failed lookup cannot pass merely because its output names
the desired model.

Cursor's supported pinned `AGENT_CLI_CREDENTIAL_STORE=memory` mode keeps the
exchanged tokens in process memory. This avoids attempts to save credentials in
the read-only home directory without adding a writable credential mount or
persisting browser sessions. Valid-key runtime checks passed without the earlier
read-only credential-store warning.
