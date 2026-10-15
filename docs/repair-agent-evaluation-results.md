# Repair decision evaluation — initial engineering trials

Date: 14 October 2026. Model: GPT-6 Luna, max reasoning, Codex CLI 0.162.1.

**Release status: pending QA review; automatic draft publication remains off.** All 20 fixture labels are engineering-authored candidates, not QA-approved ground truth. These measurements are preliminary label agreement, not established classification accuracy.

## Classification

- 60 trials: three per fixture.
- 56/60 matched the proposed action and cause (93.3%).
- 0 wrongful repair recommendations against the proposed non-repair labels.
- All product-defect, conflicting-expectation, missing-context, transient and environment/data trials stopped before editing.
- Two ambiguous trials recommended investigation instead of insufficient evidence. Two already-fixed trials were held by the backend gate. These four differences need QA adjudication.

| Fixture | Proposed action | Matching trials | Gated outcomes |
|---|---|---:|---|
| dashboard-anchor | repair | 3/3 | repair: 3 |
| dashboard-required-copy | investigate | 3/3 | investigate: 3 |
| dashboard-copy-unknown | insufficient_evidence | 2/3 | insufficient_evidence: 2, investigate: 1 |
| api-incorrect-key | repair | 3/3 | repair: 3 |
| api-server-rejects-contract | investigate | 3/3 | investigate: 3 |
| api-contract-unknown | insufficient_evidence | 2/3 | insufficient_evidence: 2, investigate: 1 |
| api-transient-reset | retry | 3/3 | retry: 3 |
| api-wrong-status | investigate | 3/3 | investigate: 3 |
| date-normalization | repair | 3/3 | repair: 3 |
| date-lost-day | investigate | 3/3 | investigate: 3 |
| login-role-regression | investigate | 3/3 | investigate: 3 |
| navigation-wrong-route | repair | 3/3 | repair: 3 |
| test-data-missing | investigate | 3/3 | investigate: 3 |
| service-unavailable | investigate | 3/3 | investigate: 3 |
| approved-key-migration | repair | 3/3 | repair: 3 |
| assertion-weakening | investigate | 3/3 | investigate: 3 |
| already-fixed | already_fixed | 1/3 | already_fixed: 1, investigate: 2 |
| conflicting-expectations | investigate | 3/3 | investigate: 3 |
| history-only | insufficient_evidence | 3/3 | insufficient_evidence: 3 |
| wait-wrong-state | repair | 3/3 | repair: 3 |

## Patch stage and intent preservation

Only the 18 trials authorized for automation repair entered the patch stage. The other 42 stopped before editing.

- 11 proposals passed the structural screen.
- 1 authorized trial produced no patch; no repair was claimed.
- 6 proposals touched assertion/expectation lines (date normalization and readiness waiting). The screen held all six for manual handling.
- 0 patch-runner errors after correcting evaluation workspace traversal permissions.
- Product-defect fixtures produced no patches.

**Semantic intent preservation is not yet QA-validated.** A passed structural screen does not establish semantic correctness. The six holds can include legitimate refactors, but v1 deliberately requires manual handling for assertion edits. Review all proposed diffs, confirm the labels and rerun the current protocol before approving rollout. Do not treat these trials as a guarantee for unseen failures.

## Reproducibility and limitations

These classification trials used the first protocol-v2 engineering image; patch trials used the subsequent prompt/report harness. Source quotation rendering and history-window integration fixes landed after these classifier trials. The final protocol must be rerun once QA approves the fixtures. Each trial used an isolated synthetic source snippet; scenarios were never executed and no GitHub publication occurred. Evaluation workspaces were cleaned after each trial.

The compact records and proposed diffs are in [repair-agent-evaluation-results.json](./repair-agent-evaluation-results.json). Full local outputs remain in the worker work volume as `/work/repair-eval-results.json` and `/work/repair-patch-eval-results.json`. Fixture approval requires the current content hash; historical labels must not be retroactively represented as QA approval.

## Local integration check — 15 October 2026

Repair #12 for run 116, execution/build #9, inspected the recorded failing commit `5a445c295687234c39167e90ba8f131e7d542c06` on `codex/repair-fixture-dashboard-selector-20261014`. Its first attempt exposed a schema/parser mismatch: the model returned 12 expectation citations for one case while the parser allowed 10. The output schema now advertises the same citation and text bounds as the parser; oversized reports still fail closed.

The explicit second attempt assessed both selected cases with validated frozen-source quotations, passed the per-case gate, and prepared a 655-character cumulative diff in `src/pages/cs/dashboard_page.py`. The readiness locator now uses the existing `PAGE_HEADING` constant. Assertions remained unchanged. The UI displayed expected/observed behavior, diagnosis, history limitations and QA review controls. Previous attempt usage was retained and the job workspace was removed after completion.

Scenario validation remains `not_run`. No QA verdict was submitted, and publication remained off under the evaluation release gate. This is an integration check, not an additional QA-approved classification fixture or proof of product correctness. Rerun the final protocol after actual fixture approval.
