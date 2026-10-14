# Local repair worker verification — 2026-10-14

The local worker completed classification, patch capture, draft PR publication and workspace cleanup against a historical commit that still contained the defect. The earlier assertion-only experiment was not used.

- Test run 116, execution 164 (build #8), TC-1645: a real Playwright timeout waiting for the queue country dropdown. The SG Team Lead scenario unconditionally selected ID in its original navigation step.
- Failing source: `dd1053c8a2bdd5da34c09356695719fc76e603a1` in `ninja-van/qa-cs---py`.
- Repair #7 used execution-commit mode with PR base `codex/repair-e2e-20261014-dd1053c`, a separate branch at that source. Current master was left unchanged.
- Triage recorded `baselineState=defect_present`, `cause=automation_defect`, `action=repair`. The worker produced a small optional-country-selector check in `src/pages/cs/queues.py` and `tests/steps/web/queues_steps.py`, preserving scenario assertions.
- Published draft: https://github.com/ninja-van/qa-cs---py/pull/16, head `60249118da133d72ff20fcf2a8d56ce7712a4d4a`. This is a historical verification PR, not a proposed fix for current master.
- Independent local `uv run --no-sync -m nv.base.nv_runner --tags TC-1645 --test-data default --automation-mode web --ignore-previous-errors` check passed at the draft's head commit. The QA checkout was restored afterward. The full regression was not run; worker metadata correctly remains `validation=not_run` because this check happened separately after publication.
- Repair #9 then classified the same original failure against the patched `testsaurus/repair-7` branch. It finished `triaged` / `already_fixed` on attempt 1, with no patch, no PR publication, and the original failing execution preserved.
- Both job workspaces were removed. The account-login volume and persisted job/attempt/evidence history were retained.

The live check discovered an output-path bug: repair reports were directed into an uncreated nested directory. The report now uses the pre-created `.repair-output` directory, and a subprocess regression test checks that it can be written/read. Repair #7's first unsuccessful attempt is preserved; its explicit retry succeeded.

The earlier lease-expiry episodes coincided with local Mac sleep/wake events. During this verification the computer was kept awake temporarily. Heartbeats remained active during Codex execution; the worker now serializes renewals, tolerates transient outages within a five-minute lease, and caps automatic lease recovery at two replacements. Host sleep beyond the lease still interrupts a local attempt by design.

Validation: 114 affected backend unit tests, 4 rollback-only PostgreSQL checks (triage persistence plus real daily selection), 14 worker process/CLI/lease checks and 14 focused frontend tests passed. Backend, frontend and shared typechecks passed. Daily scheduling remains manual/off at the user's request; its configurable time/timezone is available in project repair settings. Running, non-ingested and opted-out executions are excluded by the daily selection checks.
