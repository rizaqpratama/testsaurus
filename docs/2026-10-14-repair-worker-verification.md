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

## Dashboard selector verification and UI checkpoint

- Pushed fixture branch `codex/repair-fixture-dashboard-selector-20261014` at `5a445c295687234c39167e90ba8f131e7d542c06`. Its dashboard locator searches for “Case Lifecycle and Operational Insights”; the rendered UI uses “Case Lifecycle & Operational Insights”.
- Before that change, TC-32663, TC-32666 and the unrelated TC-1645 control passed locally. At the fixture commit, the two dashboard cases failed with missing-element assertions and TC-1645 passed. The runner used `uv run --no-sync -m nv.base.nv_runner` with those three case tags, tracing enabled and the default web test profile.
- Imported the real JUnit/Allure results into local run 116, execution 165 (build #9): two failed, one passed, 64 unselected cases skipped, and 25 attachments. The export omitted JUnit case references, so a correction archive added `tcRefId` properties from the original Allure tags without changing results or evidence. External notifications were suppressed during the local correction import.
- Repair #10 inspected that exact failing commit and targeted the fixture branch. Both classification and patch generation recorded `gpt-6-luna` with `max` reasoning. Screenshots, successful dashboard API responses and the source mismatch supported an automation-defect diagnosis.
- Draft PR https://github.com/ninja-van/qa-cs---py/pull/17 replaces the duplicated heading string with `self.PAGE_HEADING`. It changes only `src/pages/cs/dashboard_page.py`. QA validation remains pending; no post-patch scenario run was performed or claimed. The worker workspace was removed after completion.
- The Repair page now prioritizes the job outcome, draft PR, classification and collapsible evidence. Measured input, cached input and output usage are displayed with a clearly labeled API-equivalent cost estimate. The browser-only Developer preview and its unused simulation code were removed.
- Checkpoint validation: 176 focused backend tests, 17 frontend tests and 19 worker tests passed. Backend, frontend and shared typechecks passed. The local browser confirmed that the real repair and draft PR remain visible and the Developer preview is absent.
