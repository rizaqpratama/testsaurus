# Classification before automation repair

Approved scope: classify recorded failures before fixing automation or publishing a PR. Retry is a recommendation with reasoning only; no test rerun, workflow dispatch, or retry button is added for that recommendation.

## Flow

1. Opted-in automated runs queue selected failed scenarios using **Classify failures**.
2. The worker prepares its isolated repository checkout and loads existing scenario snapshots, errors, step results, recent matching execution history, bounded text attachments, and supported screenshots.
3. A distinct read-only Codex pass returns suspected cause, repeatability, agent confidence, recommended action, reasoning, cited evidence, and missing-evidence limitations.
4. The backend persists the decision under the current worker lease. Retry, investigation, and insufficient-evidence recommendations finish as `triaged`, preserving the original test failure and creating no patch or PR.
5. Only a high-confidence automation defect with cited evidence and no suspected intermittent failure enters the separate workspace-write repair pass. Backend phase, completion, and publishing gates enforce this decision.
6. If code inspection contradicts the automation diagnosis, no patch is accepted. Otherwise the existing path policy and unvalidated draft publishing flow apply.

## Decisions

Cause and repeatability are separate: API/application flow, environment, data/setup, and automation failures can all be intermittent. A timeout, 500 response, or one historical pass does not establish flakiness. Historic comparisons include repository, commit, configuration version, and plan digest; changed environments/data remain a limitation. No new result is described as reproduced, passed on retry, or validated.

The UI shows the classification, its reasoning and supporting evidence, and states explicitly that retry is a recommendation only. There is no GitHub workflow capability requirement or additional workflow permission for this slice.

## Evidence and boundaries

Attachment access is authenticated by the worker token and current lease, constrained to the selected job items, execution, and server project/repository assignment. The backend reads storage on the worker's behalf; it does not send storage credentials or arbitrary URLs to the agent. Text is redacted. Evidence is bounded to 20 considered attachments, six supported screenshots, 2 MB per attachment, and 8 MB total, with at most 200,000 text characters. History is limited to 30 recent matching scenario results. Unsupported formats or unavailable storage are recorded as limitations.

The read-only phase forbids repository execution and test/API calls in its prompt; its filesystem sandbox denies repository writes. The wrapper verifies that source files remained unchanged before accepting triage. The model's action recommendation cannot override the backend edit gate.

Legacy patches and published PR links remain visible. Unclassified legacy patches cannot publish through the new gate. No automatic QA rerun or validation is implemented here; actual QA validation and scheduled discovery remain separate follow-ups.
