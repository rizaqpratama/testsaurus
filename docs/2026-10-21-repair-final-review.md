# Final uncommitted-change review — 21 October 2026

Scope: all tracked changes and new files against
`139da8695dcb8646201c64d4a8a7e45d02aeabc9` on
`codex/codex-cli-repair-agent-design`. Reviewed against AGENTS.md, DESIGN.md,
the frontend design-system guide, the OpenCode migration plan, continuous
investigation plan and report-recovery agreement. The user authorized fixing
confirmed findings and committing/pushing after verification.

## Standards

Three confirmed findings, all fixed:

1. The local database refresh utility could use a remote host from backend/.env.
   It now accepts only loopback hosts, removes libpq address/service overrides,
   validates the port and rejects reserved/connection-string database names.
2. A failed existence query could be interpreted as an absent database, allowing
   replacement without a safety backup. Query errors now abort. Archives are
   checked before destructive commands; a successful nonempty backup is required
   for an existing database. Backup rotation occurs only after successful restore.
3. The investigation overview error banner lacked the documented destructive
   border tokens. The canonical border styling is now applied.

The database script was tested locally with isolated fake clients, never a real
database. After clarification, the helper and its tests are kept local and are
not distributed with this branch; their review results below are historical.

## Spec

Three confirmed findings, all fixed:

1. Lease recovery now persists unfinished provider calls as interrupted with
   unknown usage, preserving completed calls and other attempt metadata. This
   applies both to recovery and exhaustion of automatic recovery attempts.
2. Historical overview selection retains executions that were unfinished at the
   cutoff even when they completed later. Later updates cannot rewrite the
   snapshot's job status.
3. An explicitly retried, unaccepted report appears queued while awaiting a slot,
   rather than inheriting the previous attempt's failed status. A retry after a
   historical cutoff does not change the prior snapshot.

The proposed missing-provider-row finding was rejected: the existing report
detail already renders provider/model/status for executions without usage.

## Verification

- Worker: 131 tests passed.
- Backend repair: 210 tests passed, including all 26 PostgreSQL tests using
  isolated schemas or rolled-back temporary tables.
- Frontend test-run and repair utilities: 226 passed, 7 existing skips; the
  focused overview tests also passed after the border change.
- Local refresh script: 13 isolated command-stub tests passed.
- Backend/frontend typechecks, shared build, shell/JavaScript syntax checks and
  git diff checks passed. Graphify was updated.
- Configured private credentials were checked against tracked/untracked files;
  no matches were found. Private environment files remain ignored.
- The real build 4/job 2 report had already completed successfully with all 20
  findings; review did not rerun paid investigation or create a PR.
- Full application E2E and authenticated browser visual checks were not run.

Totals: Standards 3 fixed; Spec 3 fixed. No confirmed review blockers remain.
