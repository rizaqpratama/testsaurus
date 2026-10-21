# Repair agent: from failed build to a QA-requested draft PR

Testsaurus turns recorded test failures into a reviewable investigation. QA decides whether to request a fix; the OpenCode worker prepares eligible automation changes, and the backend publishes a draft PR only when a usable patch passes its checks.

## A short presentation script

> When a regression build fails, we ingest its results and evidence into Testsaurus. The agent inspects the recorded failures and repository code, then explains each case without editing anything. QA reviews that summary. If QA clicks **Create draft PR**, the agent reassesses the findings and prepares only supported automation fixes. The backend checks the patch and opens one combined draft PR. Application, environment, data and uncertain issues stay visible for investigation. The proposed fix still needs QA and developer validation.

## End-to-end flow

![End-to-end repair flow](./diagrams/repair-end-to-end.svg)

[Download PNG](./diagrams/repair-end-to-end.png) · [Editable Mermaid source](./diagrams/repair-end-to-end.mmd)

1. **Capture a complete build.** CI or the local replay script ingests JUnit results and Allure evidence against a specific execution. A completed/failed build, final report readiness, failed/error cases and per-run repair opt-in are required before investigation. Local replay uses the same ingest and repair APIs.
2. **Queue one investigation.** QA can use **Investigate this build**. Final ingest can also queue it when the backend auto-queue switch is explicitly enabled; that switch is off by default. Duplicate requests return the existing investigation. A new build may have a new investigation even at the same commit.
3. **Investigate without edits.** The Docker worker checks out and records an exact source SHA. The default is the latest selected branch; execution-commit mode can inspect the failing revision instead. OpenCode owns the agent loop and tools. Provider configuration selects either Cursor Composer 2.5 (with optional DeepSeek for images) or the ordered OpenCode free → direct DeepSeek → Gemini chain. New investigations select at most 20 failed cases and diagnose them in groups of five; additional failures remain visible as not investigated. Each selected case receives an independent finding.
4. **Stop for QA review.** Repair Lab shows each case's summary, suspected cause, evidence, limitations and recommended action. No source patch or PR is prepared in this first pass, including when a case looks repairable.
5. **QA requests preparation.** A user with test-run write permission clicks **Create draft PR** after reviewing the report. Publishing must be configured, repairs enabled, and at least one reviewed finding must be repair-eligible. The backend records this intent and queues a second pass under the same investigation. The original review remains available. The second pass rechecks the evidence at the pinned SHA, so the classification can change if inspection contradicts it.
6. **Prepare and publish conditionally.** Only eligible cases enter code preparation. Accepted changes accumulate in one patch. If no safe change can be prepared, the outcome is **Fix preparation blocked**, with reasons and no PR. Otherwise, the backend validates and publishes at most one combined draft PR using its own GitHub publishing credential.

The backend checks supported text diffs and paths under `src/` or `tests/`, applies the patch to its pinned source, and blocks publication when the base branch has advanced or an existing repair branch was changed externally. A publication failure retains the patch for **Retry draft PR**, without another AI investigation.

## How a failure is classified

The agent combines saved scenario steps/background, step results and errors, supported text attachments and screenshots, recent matching execution history, and source code at the selected baseline. It compares the inspected revision with the failed execution revision. Missing attachments or mismatched historical context remain explicit limitations.

These are evidence-based hypotheses, not proof from rerunning a scenario. Classification is per case: one environment failure does not prevent another case from receiving an automation diagnosis.

| Suspected cause | Meaning | Example |
| --- | --- | --- |
| `automation_defect` | The test implementation appears wrong while the intended expectation remains valid. | A locator points at the wrong element despite evidence for the expected element. |
| `api_or_application` | The observed application/API behavior may violate the expected behavior. | An authorization flow returns a role or access result inconsistent with the requirement. |
| `environment` | Runtime infrastructure or environment conditions may explain the failure. | A service is unavailable; the available evidence points to connectivity or deployment conditions. |
| `test_data` | The required data or setup may be missing or incorrect. | A prerequisite record or fixture is absent. |
| `unknown` | Available evidence does not establish the source. | A timeout has no matching screenshot or useful error context. |

The cause is only one field. Each finding also records:

| Dimension | Allowed values | Why it matters |
| --- | --- | --- |
| Repeatability | `suspected_intermittent`, `consistent_failure`, `unknown` | Suspected intermittency prevents code repair. A timeout or one historical pass alone does not prove flakiness. |
| Confidence | `low`, `medium`, `high` | Only high-confidence findings can authorize repair. This is the agent's assessment, not a measured probability. |
| Baseline state | `defect_present`, `already_fixed`, `unknown` | The defect must still exist in the pinned baseline. A different SHA alone does not prove it was fixed. |
| Recommended action | `retry`, `repair`, `investigate`, `insufficient_evidence`, `already_fixed` | The proposed next step; the backend enforces the repair eligibility rule. |

## What each recommended action means

| Action | What happens |
| --- | --- |
| `repair` | Candidate for code preparation after QA's request, only if every repair condition passes. |
| `retry` | Recommendation for a controlled rerun; this feature does not execute it. |
| `investigate` | Continue manual/product/environment/data investigation; no automated edit. |
| `insufficient_evidence` | Gather missing evidence before deciding on a fix; no automated edit. |
| `already_fixed` | The selected baseline appears to contain the fix; no unnecessary edit. The backend requires an already-fixed baseline, high confidence and supporting evidence to retain this action. |

Cause and action are separate: an environment issue may receive a retry recommendation, while an uncertain automation issue may need investigation. The model does not get to authorize edits on its own.

## The backend repair gate

![Backend classification and repair gate](./diagrams/repair-classification-gate.svg)

[Download PNG](./diagrams/repair-classification-gate.png) · [Editable Mermaid source](./diagrams/repair-classification-gate.mmd)

A finding is repair-eligible only when all of these hold:

- Cause is `automation_defect` and action is `repair`.
- The selected baseline is `defect_present`.
- Confidence is `high`.
- Repeatability is **not** `suspected_intermittent`; `unknown` is allowed if the other conditions pass.
- Reasoning is non-empty and at least one non-empty evidence citation is recorded.

Unsupported repair recommendations are downgraded to `retry` for suspected intermittent failures, or `investigate` otherwise. Even an eligible finding cannot start editing during the initial review pass. QA's explicit request and the backend's review-stage gate are separate requirements.

The repair pass also returns a broader report classification: `automation_defect`, `suspected_application_bug`, `environment_or_data`, `not_reproduced`, or `unknown`. This is a separate output from the per-case triage cause. A repair pass that does not confirm `automation_defect` cannot contribute an accepted new patch.

## Example to explain the decision

Imagine one build has four failures:

| Case | Recorded finding | Result after QA requests a draft PR |
| --- | --- | --- |
| A | High-confidence automation defect, still present, supported by evidence | Agent may prepare a fix after reassessment. |
| B | Suspected application authorization problem | Preserve the finding for product/dev investigation; no automated edit. |
| C | Environment failure with suspected intermittency | Recommend retry, without rerunning anything. |
| D | Missing evidence; cause unknown | Report what is missing; no speculative fix. |

If case A produces an accepted patch and publishing checks pass, one draft PR contains that change. The report continues to show B, C and D as needing other action. If A cannot produce a safe change either, no PR is created.

## Boundaries to state during the presentation

- This feature investigates recorded failures and prepares proposed automation fixes. It does not rerun QA scenarios, dispatch validation workflows, or mark a repair verified. Draft PRs say validation has not run.
- Original test results and attachments remain the record of what actually happened. AI findings do not turn failed tests into passes.
- OpenCode runs in an isolated workspace. The backend keeps the publishing credential; the agent does not receive it. Read-only diagnosis and repair editing use different workspace permissions.
- Checkpoints and leases retain accepted progress through bounded worker recovery. Internal batches are parts of one build report and one potential PR.
- Reported tokens and reference cost estimates may be partial or unavailable. They are not the company subscription invoice. Debug diagnostics live in worker logs when enabled.

## Code references

The diagrams include SVG and PNG exports for presentation use. They were rendered with Mermaid CLI 12.0.0 using the [rendering configuration](./diagrams/mermaid-config.json); the Mermaid sources remain editable.

- [Classification values and backend edit gate](../shared/src/automation-repair-triage.ts)
- [Build orchestration](../repair-worker/build-runner.mjs)
- [QA request, checkpoints and completion](../backend/src/automation-repairs/automation-repairs.service.ts)
- [Evidence collection](../backend/src/automation-repairs/automation-repair-evidence.service.ts)
- [Patch and publication checks](../backend/src/automation-repairs/automation-repair-publisher.service.ts)
- [Deployment and operational guide](./automation-repair-worker.md)
