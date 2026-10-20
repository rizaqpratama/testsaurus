# OpenCode repair worker implementation checklist

Plan: [implementation_plan.md](./implementation_plan.md)

Status: Implemented and activated locally. OpenCode uses Composer 2.5 primary and Gemini 2.5 Flash-Lite fallback. Both keys, model access, backend compatibility and hardened runtime checks passed.

Results: [verification record](../../../2026-10-20-opencode-repair-worker-verification.md).

## 1. Compatibility gate

- [x] Review and pin a compatible OpenCode + Cursor protocol provider runtime set.
- [x] Prove both providers use OpenCode tools/permissions for code, reads and edits.
- [x] Assert the new runtime has no Cursor CLI/local SDK agent execution path.
- [x] Verify Cursor API-key access to exactly `composer-2.5`.
- [x] Select and verify an exact Gemini model for source, tools, images, reports.
- [x] Capture redacted report, event, usage, and failure fixtures for both routes.
- [x] Prove read-only/source isolation, writable scratch, config suppression,
      descendant cancellation, and retry/deadline controls.
- [x] Record compatibility results and resolve any blocker before migration.

## 2. Shared/backend contracts

- [x] Add explicit harness metadata and bounded per-execution provider records.
- [x] Add backend capability preflight before OpenCode workers claim jobs.
- [x] Add lease-fenced idempotent execution lifecycle persistence.
- [x] Extend checkpoint linkage, recovery selection state, and usage aggregation.
- [x] Preserve legacy metadata, protocols, usage, and case/publication gates.
- [x] Verify JSON persistence capacity; add migration only if evidence requires it.

## 3. Runtime and execution adapter

- [x] Extract the common execution contract and whole-process boundary.
- [x] Implement OpenCode invocation, event/report extraction, normalized failures.
- [x] Build all reviewed dependencies/config into an immutable runtime image.
- [x] Isolate selected credentials, sessions, caches, and temporary configuration.
- [x] Retain the previous pinned image for deployment rollback and add startup isolation checks.

## 4. Fallback and restoration

- [x] Implement the documented failure decision table with typed provenance.
- [x] Bound primary retry and Gemini fallback within one absolute deadline.
- [x] Reserve fallback time and account for internal/structured-output retries.
- [x] Reap processes and restore the trusted pre-call checkpoint before retries.
- [x] Preserve accepted earlier groups and reprepare identical evidence.
- [x] Persist Gemini selection for the phase; start the next phase with Composer.
- [x] Ensure cancellation, lease loss, opt-out and budget expiration prevent fallback.

## 5. Reporting and UI

- [x] Retain failed-provider usage and explicit unknown/interrupted measurements.
- [x] Deduplicate execution/checkpoint retries and preserve legacy totals.
- [x] Add sanitized switch reasons to existing history and log-only diagnostics.
- [x] Show actual provider/model execution rows with correct incomplete pricing.
- [x] Keep unknown Gemini/bridge costs unpriced and old records readable.

## 6. Verification and rollout preparation

- [x] Pass targeted worker, backend, frontend, shared build and type checks.
- [x] Pass hardened account-free isolation/cancellation container probes.
- [x] Complete credentialed primary/fallback/image smoke and deterministic error/recovery checks.
- [x] Verify QA-requested draft PR flow still uses backend-only publishing (PostgreSQL/unit fixtures; no external PR created).
- [x] Update Compose/env template, runbook, pins, and third-party documentation.
- [x] Record results, update graphify after code changes, and prepare rollback.
- [x] Run the compatible local backend, verify UI contracts, and switch one worker after gates pass.
