# Repair draft PR publishing

The normal outcome of an accepted automation repair is a draft GitHub PR. QA reviews code in GitHub; Testsaurus shows the investigation, publishing progress, errors/retry, and PR link. Triage outcomes that do not justify a code change continue to finish without a PR. Scenario validation remains a human responsibility.

## Implementation

1. Replace project PAT storage with a backend-only publishing credential provider, initially backed by `AUTOMATION_REPAIR_GITHUB_TOKEN`. Keep repository-aware credential lookup separate so a future GitHub App can supply installation tokens. Do not implement the App in this change.
2. Queue every accepted patch for publication automatically. Preserve patches internally for retries, existing lease/triage/run opt-in checks, and base-SHA checks. Missing configuration is a visible publishing failure, never a silently successful patch-only outcome.
3. Remove public diff payloads, the diff viewer, initial manual publish action, auto-publish toggle, and project credential inputs. Expose only publishing configuration status; keep a retry action for failed/legacy unpublished repairs.
4. Drop obsolete project credential and auto-publish columns through a new migration. Update operator configuration/docs and focused regression tests.

## Validation

- Backend tests: server credential readiness, no credential in public settings, accepted patches always queued, no-patch outcomes not published, missing configuration/errors/retries, patches absent from public jobs/attempts, and migration up/down on disposable PostgreSQL if available.
- Frontend tests: no PAT/toggle/diff/initial publish controls; visible configuration status, pending publication, PR links and failure retries.
- Shared build and backend/frontend typechecks; existing repair worker tests.
- Update graphify after edits.

## Deployment

Set `AUTOMATION_REPAIR_GITHUB_TOKEN` in the backend environment with repository Contents and Pull requests write access, run migrations, and restart the backend. The migration discards old project publishing tokens; reverting the migration recreates empty columns and cannot restore those tokens. No fallback to personal/project integration credentials is provided. This change does not configure secrets, start workers, publish live PRs, or change branch/tag selection.

## Progress

- Implemented backend platform credentials, automatic draft publication, public diff removal, simplified QA UI, configuration examples, and migration.
- Verified shared build and backend/frontend typechecks.
- Backend: 137 tests passed, including PostgreSQL repair and migration checks, with Node/PostgreSQL set to UTC. All 65 application migrations applied on a fresh disposable pgvector/PostgreSQL 18 database; obsolete columns are absent. Migration rollback restores empty defaults and preserves unrelated settings.
- Frontend: 27 focused tests passed. Worker: 19 tests passed.
- Disposable database container and its data removed. No user database, credentials, or live GitHub resources changed.
