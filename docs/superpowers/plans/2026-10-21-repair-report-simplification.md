# Repair report simplification — Action queue

Date: 2026-10-21
Status: Implemented locally; verification recorded below.

## Decision

Use the Action queue variant selected in the interactive proposal. Replace the split case browser with expandable rows. The repair report answers three questions: what did the agent find, what should happen next, and what recorded evidence supports the finding? The existing test result remains the destination for execution steps, full logs, and all attachments.

Reference: the Action queue variant in the conversation's repair-report-simplification visualization. The mockup uses two example cases; production retains search, outcome filtering, and pagination for the full report.

## Report structure

1. One header with build/run context, report status, and a concise outcome summary. Use server progress totals, not counts inferred from the currently loaded case page. Mention excluded or unreviewed failures whenever present.
2. One primary action appropriate to the actual job state: Create draft PR, Review draft PR, Retry draft PR, or Continue locally. Preserve current permission, eligibility, publication, and run-enable checks. Active jobs show progress; historical or cancelled reports never imply they can resume. The local handoff keeps its existing snapshot behavior.
3. Keep validation status explicit beside prepared changes or the PR action. A prepared patch or high agent confidence must never imply that a scenario passed.
4. Display blocking errors once, with the supported recovery action. Distinguish patch preparation blockers from PR publication errors.
5. The action queue follows immediately. Remove the View evidence jump button when its destination is this adjacent queue.
6. Group baseline/source revision, changed files, usage, worker metadata, attempt history, and full saved analysis under a collapsed Investigation details section. Avoid repeating the report summary there.

## Action queue behavior

- Each row shows case reference, title, and one outcome label. Do not repeat the reference and title inside the expanded content.
- Expand at most one case at a time; allow all cases to be collapsed. Initially expand the first case needing action, otherwise the first loaded case.
- Rows expand in normal page flow. Remove the separately scrolling case navigation and evidence panes.
- Retain search by case ID/title/finding and outcome filtering. Label counts as loaded-case counts when pagination is incomplete. Omit the outcome control when only one outcome exists.
- Preserve the expanded case and open disclosures across background refreshes using stable item IDs. If a filter hides the expanded case, collapse it rather than opening a different case unexpectedly.
- Use semantic buttons with aria-expanded/aria-controls, visible focus, and keyboard activation. Keep the layout readable at narrow widths and in both themes.

## Expanded case content

### Finding

Use finding.summary, with the existing saved reasoning fallback for older reports. Keep diagnosis separate from the preparation outcome: a preparation summary must not overwrite the original finding.

### Proposed change, blocker, or next action

- Prepared: show preparation.summary as Proposed change and state that validation has not run.
- Blocked/no change: show the saved preparation.summary under Blocker or Preparation outcome. Do not label an unprepared case as a successful fix.
- Repair recommended: explain that QA can request preparation through the report-level action; do not imply a patch exists.
- Retry/already fixed: recommend a rerun without implying that one has been started or that source inspection validates behavior.
- Investigate/insufficient evidence: give a conservative next step to review or continue locally. Use the recorded finding for specific remediation; do not invent fixture resets or other case-specific actions from cause/confidence enums.
- Pending, excluded-by-limit, stopped, and migrated historical cases retain their explicit explanations. Do not fabricate individual historical findings or promise automatic follow-up.

### Evidence recorded by the agent

Combine the current Agent analysis, Supporting evidence, and Inspected source presentation into one coherent section. Show the saved evidence statements and verified source references; longer reasoning remains available in full analysis.

The current contract provides evidence as string[] and source references as path/line pairs. It does not provide reliable attachment-to-statement references. Therefore:

- Do not call every available attachment a citation.
- Do not heuristically match attachment names or IDs in prose to create links.
- Keep existing repository/path/commit validation for source links.
- Preserve every saved evidence statement and limitation in expandable full analysis; avoid arbitrary truncation that could hide a material caveat.
- Confidence, repeatability, baseline classification, and limitations belong in the detailed analysis, rather than a permanent four-field grid.

### Open test result

One link leads to the exact saved build/case result using resultsPath. Remove the duplicated Failure log and Screenshots and attachments listings from the repair report. Keep their data available for existing local handoffs and historical compatibility.

If the result link is missing, explain that execution details are unavailable for that saved case. Do not construct an unverified destination.

## Implementation sequence

1. Add small frontend presentation helpers for case finding, outcome label, and supported next-action text. Cover the state matrix before connecting them to the layout.
2. Refactor BuildRepairCaseOutcomes.tsx into the expandable action queue, preserving search, filters, loaded-case messaging, and pagination integration.
3. Extract or compose the concise finding/action/evidence body. Adjust AutomatedRepairTriage.tsx so full analysis remains accessible without restoring the old nested disclosure stack.
4. Simplify AutomatedRepairJobDetail.tsx and AutomatedRepairLab.tsx: one summary, contextual actions, one blocker display, and one investigation-details area. Retain existing publication safeguards and polling behavior.
5. Update focused tests and verify the actual local report in the browser. Refresh the repository graph after code changes.

Likely files:

- frontend/src/components/test-runs/BuildRepairCaseOutcomes.tsx and its tests
- frontend/src/components/test-runs/AutomatedRepairTriage.tsx
- frontend/src/components/test-runs/AutomatedRepairJobDetail.tsx and its tests
- frontend/src/components/test-runs/AutomatedRepairLab.tsx and its tests
- A small frontend presentation helper and tests, if needed

## Verification and acceptance

- A reviewer sees one report outcome and one relevant primary action without repeated count summaries or validation callouts.
- A case can be understood from its finding and next action without opening a stack of disclosures.
- Full logs and the all-attachments list appear on the test result, not twice in the repair report.
- Search, filter, expansion/collapse, pagination, background refresh, and exact-build result navigation work together.
- Test prepared, blocked, no-change, review-ready, queued/running, publication failure, cancelled, capped/incomplete, historical, empty, and missing-link reports.
- Preserve existing restrictions on PR creation and all URL validation.
- Run focused frontend tests and frontend type checking. Browser-check desktop and narrow layouts, both themes, long case names/evidence, keyboard operation, and return navigation from the result.

## Scope boundary

The first implementation uses the existing API contract and does not change repair execution, worker prompts, stored reports, or authorization. Unrelated backend/worker changes already in the working tree remain separate.

Structured attachment citations and a dedicated agent-written next-action field would require coordinated shared/backend/worker changes and compatibility handling. Treat those as a follow-up if needed; they are not prerequisites for this UI simplification.

## Implementation verification

- 75 focused tests passed across case presentation, action queue interaction, report actions, refresh/pagination, and local handoffs.
- Frontend type checking passed.
- Live build #5/report #9 checked for exact-build test-result navigation and return to the repair report.
- A temporary synthetic fixture using the real queue component and compiled stylesheet checked at 390px in light and dark themes. The authenticated app prevents iframe embedding, so narrow-width verification was isolated to the component.
- Raw failure logs and complete attachment lists remain on the original test result; the report retains saved findings, evidence statements, source references, and full analysis.
