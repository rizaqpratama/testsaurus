# Cursor repair token usage and estimated cost

RequestFeedback = true

Status: implemented pending live verification (worker, backend, and frontend suites updated 19 October 2026)

## User-visible result

Replace the unavailable-only message under Technical details with measured
Cursor input tokens, cached input, output tokens, and an estimated USD model
cost when the CLI supplies valid counters. Keep the existing phase/attempt
breakdown and show the requested/confirmed Composer model. Label these as
CLI-reported usage and estimated model cost, not the company's invoice or
subscription charge. Explicitly identify partial or unavailable measurements.
The default remains Composer 2.5, with user-triggered PR publishing unchanged.

This applies to new investigations after deployment. Historical Cursor reports,
including job 14, stored null usage and cannot be reconstructed from the data
currently retained. Do not invent historical numbers or reopen completed builds.
Preserve historical Codex usage and its existing estimates.

## Research and live compatibility probe

- Official CLI output documentation describes the terminal result but does not
  guarantee token counters. The pinned `2026.10.16-e3cb207` implementation emits
  optional `usage.inputTokens`, `outputTokens`, `cacheReadTokens`, and
  `cacheWriteTokens` on its terminal result.
- The pinned CLI converts upstream total input to fresh input by subtracting
  cache-read and cache-write tokens. It also sums usage for subsequent background
  continuation turns before emitting the result. Therefore its `inputTokens`
  field must NOT be interpreted as inclusive total input in Testsaurus.
- A real API-key Composer 2.5 read-only probe read two separate synthetic files
  and returned: fresh input 5,514; cache read 12,511; cache write 0; output 123.
  The corresponding inclusive input is 18,025. This probe created no Testsaurus
  job, QA run, commit, or PR and cleaned up its temporary candidate.
- Public terminal usage is the measurement boundary. Do not scrape private
  transcripts or account-wide billing data. Do not infer usage from prompt size,
  duration, response length, or the model's own report. The public contract does
  not establish complete billing coverage for every retry/subagent, so expose
  accounting provenance and its limits rather than claiming invoice accuracy.
- Cursor's published standard Composer 2.5 rates checked 19 October 2026 are
  $0.50 fresh input, $0.20 cache read, and $2.50 output per million tokens. Fast
  is a distinct model/rate schedule ($3/$0.50/$15); never apply standard rates to
  Fast or unknown models. Cache-write pricing is not specified for Composer in
  that table; do not assume a missing rate means zero cost.

Sources: [CLI output](https://cursor.com/docs/cli/reference/output-format),
[Cursor models and pricing](https://cursor.com/docs/models-and-pricing), and the
locally inspected pinned CLI package plus the synthetic live probe.

## Implementation

### 1. Capture and normalize reported usage

Add a small Cursor usage normalizer with pinned-format tests. Accept only bounded,
nonnegative safe-integer numeric counters from a unique terminal event associated
with the invocation. Missing, invalid, duplicate, conflicting, or truncated usage
stays unknown; unknown counters never become fabricated zero usage. Optional
usage failure must not bypass or weaken report validation or repair eligibility.

Normalize the existing inclusive-input contract as:

- `inputTokens = freshInput + cacheRead + cacheWrite`
- `cachedInputTokens = cacheRead`
- `outputTokens = reported output`
- retain cache-write tokens separately when supplied

Record the source/accounting scope as Cursor terminal-reported usage, with
partial/unknown coverage when full accounting is not established. Associate the
confirmed model with the measurement; do not price unknown or mismatched models
using a convenient fallback. Preserve valid measured usage independently of
logging truncation, while missing measurements on interruptions remain unknown.
The runner's return value and `onUsage` callback must carry the same measurement
once, avoiding a second copy being added to totals.

Files: new `repair-worker/cursor-usage.mjs` and tests,
`repair-worker/cursor-events.mjs`, `cursor-events.test.mjs`,
`cursor-runner.mjs`, `cursor-runner.test.mjs`, `worker.mjs` as needed, and
`repair-worker/Dockerfile` to include the normalizer.

### 2. Preserve measurements through existing checkpoints

Extend shared usage types and backend validation with optional cache-write and
accounting-source/coverage metadata. Keep old payloads valid and preserve
`null` for unknown phases. Validate cache read plus cache write against inclusive
input and reject unsafe sums.

Update cumulative build/attempt usage aggregation to sum the new counts,
propagate incomplete coverage (including an unknown batch mixed with measured
batches), and avoid replay/double-counting accepted checkpoints. Do not add job
usage to its duplicate attempt snapshot. An uncertain model mixture must retain
uncertain pricing rather than silently using the last model's rate. Existing
JSONB fields should accommodate this without a database migration.

Files: `shared/src/automation-repair-types.ts`, backend repair worker DTO and its
validation tests, `backend/src/automation-repairs/automation-repair-build.ts` and
relevant build/usage regression suites; service aggregation/validation sites
only where required by the added fields.

### 3. Display tokens and an honest estimate in the existing panel

Extend the existing estimate helper with a separate Cursor pricing table for
verified exact Composer 2.5 identifiers. Store provider-specific rate metadata,
pricing date, and source link; preserve historical Codex rates and calculations.
Compute known cost as fresh input times its rate, cache read times its rate,
and output times its rate. Keep nonzero cache writes or other unpriced components
explicitly partial/unpriced unless their applicable rate is established.

Show input, cached input, output, and estimated reported cost in the existing
Technical details usage panel, with cache writes in the breakdown when present.
Clarify that cached tokens are part of total input. Mark incomplete coverage and
unknown model pricing explicitly. Missing historical measurements still show
unavailable. Link Cursor rows to Cursor pricing rather than OpenAI pricing.
Keep the existing disclosure/component structure and DESIGN.md tokens.

Files: `frontend/src/lib/repair-usage.ts`, `repair-usage.test.ts`,
`frontend/src/components/test-runs/AutomatedRepairUsage.tsx`, and its tests.

## Verification and rollout

- Worker tests: actual terminal shape; fresh/inclusive mapping; cache reads and
  writes; zero versus missing values; invalid/unsafe counters; duplicate and
  split events; truncation; interruption; consistent callback/return values;
  confirmed/unknown model identity; unchanged strict report validation.
- Backend tests: optional-field compatibility, cache subset constraints, sum
  overflow, cumulative batches, partial batch coverage, attempts and checkpoint
  recovery without double counting. Use isolated PostgreSQL fixtures where useful.
- Frontend tests: Composer calculations and pricing links, unknown/Fast models,
  nonzero cache writes, partial/mixed attempts, historical Codex values, and old
  Cursor unavailable states. Run changed-workspace typechecks and builds.
- Rebuild the hardened worker image and rerun isolation/runtime checks. Run an
  isolated live usage capture and compare all displayed/normalized counters and
  the calculated estimate against the actual terminal event. Do not generate a
  GitHub PR or mutate real failure evidence merely to test usage.
- Deploy compatible backend/frontend first. Check active repair work and let it
  finish before recreating the API-key worker. Keep Composer 2.5, API-key storage,
  manual PR creation, existing repair rules, and accepted checkpoints intact.
- Update the runbook and verification notes, then run `graphify update .` after
  implementation. Record any accounting limits that remain after live testing.
