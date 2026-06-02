# Task
Implement Bamboo ingest with support for both normalized JSON results and JUnit-style XML file uploads.

## Current State
- GitHub ingest exists at `POST /runs/ingest` and updates automated runs from normalized JSON results.
- Bamboo trigger support exists (`run-new`, `rerun`) and stores Bamboo build metadata, but Bamboo has no ingest path.
- The backend already uses multipart file upload patterns in several controllers.
- `fast-xml-parser` is already present in the lockfile, so XML parsing can be implemented without introducing a new package fetch.

## Objective
- Add a Bamboo-specific ingest route at `POST /runs/ingest/bamboo`.
- Support both:
  - `application/json` with normalized `results`
  - `multipart/form-data` with a `file` upload containing JUnit XML plus Bamboo metadata fields
- Reuse the existing automated-run ingest behavior where possible, while keeping Bamboo-specific auth and metadata handling separate from GitHub.

## Execution Plan
1. Add Bamboo request contracts
   - Create `IngestBambooResultsDto` with:
     - `runId`
     - `buildNumber?`
     - `buildResultKey?`
     - `buildUrl?`
     - `commitSha?`
     - `branch?`
     - `idempotencyKey?`
     - `results?`
     - `unmatchedTitles?`
     - `source?`
   - Reuse/export the existing per-test ingest result DTO shape for Bamboo JSON ingestion.

2. Add Bamboo ingest controller route
   - Add `POST /runs/ingest/bamboo`.
   - Keep it `@SkipAuth()`.
   - Use `FileInterceptor('file', { storage: memoryStorage() })` so the same route can accept multipart uploads.
   - Route behavior:
     - if `file` exists, parse XML and ingest via Bamboo service path
     - otherwise treat body as JSON Bamboo ingest
   - Continue reading `Authorization` and `x-idempotency-key` headers.

3. Refactor automated ingest logic in `TestRunsService`
   - Keep `ingestGithubResults(...)` as the GitHub wrapper.
   - Add `ingestBambooResults(...)` for normalized Bamboo results.
   - Add `ingestBambooJunitFile(...)` for multipart uploads.
   - Extract shared automated-run ingest logic for:
     - auth-independent idempotency handling
     - loading and validating automated runs
     - matching incoming results to items by `testCaseId` or title
     - updating item statuses/durations/errors
     - marking unmatched `not_executed` items as `skipped`
     - computing run summary and persisting ingest rows
   - Keep provider-specific behavior outside the shared helper:
     - GitHub keeps GitHub auth and check publishing
     - Bamboo uses Bamboo auth and updates Bamboo build metadata only

4. Implement Bamboo auth and metadata handling
   - Add `BAMBOO_INGEST_BEARER_TOKEN` config support.
   - Add Bamboo ingest auth validation mirroring GitHub ingest behavior.
   - On Bamboo ingest completion:
     - update `run.branch`, `run.commit`, `run.callbackReceivedAt`, `run.finishedAt`
     - set final run status from computed summary
     - never publish GitHub checks
   - If a `bambooBuild` row exists, update `buildNumber`, `buildResultKey`, and `buildUrl` from the payload when present.

5. Implement JUnit XML normalization
   - Parse uploaded XML into the same normalized result shape used by JSON ingest.
   - Support `testsuite` and `testsuites` roots.
   - Map testcase outcomes:
     - default `passed`
     - `<failure>` => `failed`
     - `<error>` => `error`
     - `<skipped>` => `skipped`
   - Map:
     - testcase `name` -> `title`
     - testcase `time` -> `durationMs` in milliseconds
     - failure/error text -> `errorLog` / `errorStack`
   - Reject invalid XML or XML with zero testcase rows.

6. Validate with tests first
   - Add backend tests for:
     - Bamboo JSON ingest success
     - Bamboo JUnit XML multipart/file ingest success
     - missing/invalid Bamboo ingest token
     - idempotency replay
     - Bamboo metadata update
     - invalid/empty XML rejection
     - GitHub ingest regression coverage after refactor

## Scope
- Modify `backend/src/test-runs/test-runs.controller.ts`
- Modify `backend/src/test-runs/test-runs.service.ts`
- Add `backend/src/test-runs/dto/ingest-bamboo-results.dto.ts`
- Modify `backend/src/test-runs/dto/ingest-test-run-results.dto.ts`
- Modify `backend/src/test-runs/test-runs.service.spec.ts`
- Modify `.env.example`
- Modify `backend/.env.example`

## Validation
- Run targeted backend tests for `TestRunsService`.
- Verify both Bamboo JSON ingest and Bamboo XML ingest behavior in tests.
- Re-verify the existing GitHub ingest path after the shared-helper refactor.

## Notes / Assumptions
- Bamboo ingest uses a dedicated bearer token: `BAMBOO_INGEST_BEARER_TOKEN`.
- JUnit XML matching is title-based by default; no embedded `testCaseId` convention is assumed in uploaded XML.
- This task adds ingest-only support; it does not add Bamboo webhook registration or polling.

## RequestFeedback
false
