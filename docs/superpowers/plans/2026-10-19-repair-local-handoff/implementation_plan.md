# Focused local investigation handoff

RequestFeedback = false

Status: implemented; approved by the user's request to adjust the flow and provide updated prompts.

## Implementation

- Hide handoff UI for queued/running jobs. Keep evidence accessible throughout.
- Replace global and per-case prompt duplication with one collapsed handoff after
  the case outcomes/evidence. Use Continue investigation locally for unresolved
  terminal reports, and Validate locally after a verified PR URL is available.
- Rename case disclosure labels to Evidence and analysis.
- Build a compact prompt from the latest displayed job, including worker findings,
  classification/action, limitations/blockers, relevant source references, pinned
  revisions, report/evidence links, and unreviewed cases when the worker stopped.
- Skip prepared/already-fixed cases for continued investigation and explain
  loaded/omitted coverage. Retain all relevant cases when validating a PR.
- Remove redundant placeholders and long background/step excerpts for cases with
  findings; retain bounded original context for cases without a saved diagnosis.
- Keep source revisions, evidence trust/redaction, and local execution/reporting
  safeguards. Explain that copied text is a snapshot and local work does not sync.

## Files and verification

Modify frontend/src/lib/repair-handoff.ts and tests; RepairAgentPrompt.tsx and
tests; BuildRepairCaseOutcomes.tsx and tests; AutomatedRepairJobDetail.tsx and
relevant tests. Use existing DESIGN.md tokens and UI components. No worker/API,
PR eligibility, or execution data changes. Validate prompt size with real job 19
and a large synthetic report, rerender with updated findings, test active and
terminal states, run frontend tests/typecheck, inspect the local UI, and refresh
graphify.

## Verification

Job 19's prompt decreased from 8,565 to 5,362 characters (37%) while adding
limitations/blockers and source references. Five focused frontend suites passed
(43 tests after the QA-flow additions), and the frontend typecheck passed.
Verified the actual local report: one collapsed handoff, updated findings in its
preview, no duplicate case prompts. Active-job hiding and refreshed clipboard
contents are covered by regressions. QA approval/publishing changes are tracked
separately in ../2026-10-19-qa-approved-pr/implementation_plan.md.
