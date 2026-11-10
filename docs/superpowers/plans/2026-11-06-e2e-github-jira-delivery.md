# GitHub execution and Jira delivery E2E plan

Date: 2026-11-06
Status: Implemented and validated Nov 6, 2026 (full suite 52/52). Scope changes made during implementation:

- Not built, by decision: the J21 provider-rejection/recovery and permissions/isolation journeys, and all of Batch 3 (Jira partial-delivery recovery). That is a product feature, not test coverage. No schema, migration or Execution slice was added.
- No stop confirmation dialog exists, and sync is automatic polling (3s while stopping, 30s otherwise), so the stop/sync journey drives provider state and waits for the page to follow.
- Dispatch pins no commit. The commit comes from the run configuration or the runner callback's `commitSha`, so the rerun precondition is met by the first ingest.
- Known product gap, deliberately not asserted as expected behavior: a Jira attachment upload failure is silent (the comment still posts and nothing records or shows the missing file).
- Implemented: `fake-github` and extended `fake-jira` fixtures, gated GitHub routing (`E2E_GITHUB_FIXTURE` plus the exact sentinel token), `githubRun`/`jiraIssue` fixtures with owned-resource cleanup, journeys `github-dispatch`, `github-stop-sync`, `github-settings`, `jira-delivery`, `jira-fetch`, and an opt-in live Jira smoke (`npm run test:smoke:jira`, passing against the sandbox issue).
- The live GitHub smoke test is not written (owner/repo/workflow/callback details were not provided).

## Agreed scope

- J21: GitHub dispatch → result ingestion → native failed-jobs rerun, fresh-build history, stop/sync, permissions and provider rejection behavior.
- J25: Jira Server/Data Center issue-content fetching, comments and attachments, permissions, provider failures, visible partial-delivery warnings and recovery. Use one dedicated existing Jira issue; delete only test-created comments and attachments after each test.
- Deterministic local provider fixtures are the ordinary release gate. Separately opted-in real smoke tests use the user's existing disposable GitHub repository/workflow and Jira issue/project.
- API calls prepare owned data, verify persistence and clean up. The browser performs the integration actions under test. Use named `test.step` checkpoints throughout each shared lifecycle.
- Workflow discovery/settings breadth and GitHub scheduling UI are outside this batch except the minimum discovery responses needed by execution forms. Jira Cloud is outside this plan.

Current baseline: 47/47 E2E tests passing. J09 already proves report ingestion and artifact bytes; it does not prove dispatch, GitHub correlation or Jira delivery. Existing browser run-configuration coverage should be reused rather than duplicated.

## Implementation facts that determine assertions

- Dispatch sends workflow inputs containing run/project/suite/execution IDs, selected refs, run name and compiled job-plan YAML/key. Correlation happens asynchronously after dispatch.
- The first dispatch reuses the pristine initial execution. A fresh subsequent dispatch creates another execution with its own frozen configuration/history.
- Failed-jobs rerun uses GitHub's native endpoint for the same GitHub run and Testsaurus execution. It must retain passing evidence. Do not assert that a retry creates a new Testsaurus build.
- An active build reserves the dispatch slot. A definite provider HTTP rejection releases/restores it; an ambiguous network failure can leave it reserved to prevent duplicate dispatch.
- Stop requests cancellation; the slot remains reserved until provider confirmation. Sync here means GitHub state synchronization, distinct from the destructive test-snapshot sync controls.
- Jira currently uploads files before posting a comment, catches attachment failures silently, then saves ticket/comment ID and posting time only after comment success. Posting again creates another comment and uploads files again. Recovery therefore requires a scoped product change.
- Jira Server/Data Center uses REST v2, Bearer PAT authentication and a string/wiki comment body. Existing Jira module documentation has stale endpoint examples; correct the relevant examples alongside this work.

## Batch 1 — Provider fixtures and routing

1. Add a stateful fake GitHub service to the isolated Compose stack. Implement only exercised contracts: branch/source revision lookups, workflow dispatch, run listing/correlation, run/attempt status, cancel, failed-jobs rerun and check-run publication where invoked.
2. Extend fake Jira without removing the existing E2E-123 issue used by generation tests. Support issue-content fetching, issue-specific comments, multipart attachments, stored byte retrieval, deletion of test-owned comments/attachments and controlled rejection responses.
3. Both fakes expose test-only reset/control/inspection endpoints, scoped by unique owned repository/run or ticket. Record sanitized requests and exact payload/file bytes; never record real credentials. Fail unexpected provider routes instead of returning generic success.
4. Route outbound backend requests to the fixed Compose fixture origin only with an explicit E2E flag and exact sentinel credentials. Cover every outbound path used by these journeys, including direct dispatch/correlation/check-run calls. Ordinary production origins remain unchanged; no user-supplied GitHub origin is introduced. Jira retains its system-owned base URL.
5. Keep credential resolution in Identity public facades, discovery in Management and dispatch/results/delivery in Execution. Follow the credential-custody and job-plan dispatch contracts. Do not move unrelated legacy operations or put new recovery behavior into the catch-all service.
6. Add focused behavior checks for fixture routing: the flag alone cannot redirect real credentials; sentinel credentials cannot escape to live providers in the isolated stack.

## Batch 2 — J21 browser journeys

| Journey | UI actions | Required outcomes |
| --- | --- | --- |
| Dispatch, ingest, retry and history | Dispatch a prepared automated run; inspect mixed results; confirm failed-only rerun; then dispatch a fresh build | Exact ref, refs and compiled plan received by fake; correct run/execution correlation despite an unrelated candidate; callback uses the supported real ingestion API with captured IDs; mixed outcomes and exact artifacts render; rerun calls only the native failed-jobs endpoint for the same run; passing evidence stays byte-for-byte unchanged; failed evidence updates; a fresh build preserves the prior build's frozen history |
| Stop and sync | Dispatch; cancel the stop dialog; confirm stop; click GitHub sync as provider state progresses | Cancel sends no cancellation; confirmation targets the linked run once; pending cancellation keeps the slot reserved; confirmed cancellation releases it; terminal state matches provider and survives reload; no execution evidence is deleted by state sync |
| Provider rejection and recovery | Dispatch/retry against controlled rejection, then retry after correction | Actionable integration error; no false success or duplicate build; rejected dispatch frees its reservation; rejected rerun restores previous terminal state and evidence; session remains signed in |
| Permissions and isolation | Inspect controls as authorized member, read-only member and outsider; attempt independent direct unauthorized calls | Correct controls; scope checks precede outbound writes; foreign run/execution IDs cannot dispatch, cancel, rerun or leak history; fake records zero unauthorized writes. Pin sync's existing READ_TEST_RUNS contract rather than assuming every action needs WRITE_TEST_RUNS |

Drive callbacks explicitly through the production ingestion endpoint after observing dispatch; the local fixture does not execute GitHub runners. Assert this boundary in documentation. Include concurrent/double-dispatch protection and rejection of historical/no-failure reruns where they fit the lifecycle; keep independent authorization checks separate.

## Batch 3 — Jira partial-delivery recovery

Implement the agreed user behavior before asserting it:

1. Post the comment even if some attachments fail. Show a persistent warning naming the missing files; successful comment delivery and complete attachment delivery are separate states.
2. Persist enough Execution-owned delivery information to associate the ticket/comment and each successfully uploaded or failed artifact. Preserve current legacy Jira link fields and existing rows; use the smallest compatible schema/DTO addition after reviewing existing persistence contracts.
3. Provide a browser recovery action that retries only failed attachments for that delivery. Keep the original ticket and existing successful uploads. Update the existing comment's attachment references as needed; do not create a second comment. Add Jira comment-update support to the adapter and fixture if required.
4. If comment posting fails after uploads, retain successful upload information for a deliberate retry. If updating the existing comment fails after a recovery upload, retain its uploaded ID so another retry does not upload it again.
5. Guard concurrent submissions/recovery, reauthorize each attempt and preserve original notes, verdicts and source artifact bytes. Bound retry to explicit user action; no unbounded background retries.
6. An ambiguous network failure is not proof that Jira rejected a write. Define and show an uncertain-delivery state; do not claim exactly-once delivery or blindly repost after a lost response. Exercise definite HTTP rejection deterministically first, and test the chosen uncertainty handling at the delivery boundary.

The recovery operation belongs in a dedicated Execution slice with explicit request/result contracts. Reuse Identity credential resolution and Platform storage; no new user-controlled Jira base URL. Any UI changes must follow DESIGN.md.

## Batch 4 — J25 browser journeys

| Journey | UI actions | Required outcomes |
| --- | --- | --- |
| Issue-content fetching | Enter the dedicated issue key and trigger the existing Jira-backed content-fetch flow through UI | Returned summary, description and configured acceptance criteria match the dedicated issue; fetched content appears in the intended UI fields; no comment or attachment is created by fetching; invalid/missing issue and rejected credentials show useful errors |
| Evidence delivery | Open Post to JIRA, inspect preview, choose owned ticket and post; reload | Correct ticket and acting user's sentinel PAT; Server v2 string/wiki body contains frozen case/ref, status, step outcomes, notes, tables/doc strings and artifact references; uploaded names, MIME types and bytes match source files; item-level and step-level files stay associated correctly; persisted comment ID/ticket/time match provider |
| Edited text and cancel | Edit preview; cancel once; reopen, edit and post | Cancel sends no writes; edited content reaches provider according to the formatter contract; UI and saved delivery link remain correct |
| Partial attachment delivery | Reject one of multiple uploads; post; reload; recover missing file through UI | Comment exists with successful evidence; warning survives reload and identifies missing file; recovery uploads only the missing bytes, updates the original comment and clears warning; successful attachments are not uploaded twice |
| Definite comment failure and retry | Reject comment after accepted uploads; retry through UI | No false posted state; error is visible; retry reuses accepted uploads; exactly one successful comment results; evidence and execution outcomes remain unchanged |
| Permissions and integration errors | Use missing/invalid PAT, nonexistent issue and read-only/foreign actors | Useful errors without logout or credential disclosure; no successful delivery metadata on rejection; authorization prevents provider writes for unauthorized actors; source objects remain intact |

Use representative text and image files, including one step attachment. Assert Jira-hosted bytes rather than only links or request counts. Independent repeated posting remains an explicit new delivery; recovery operates on a saved delivery, not the generic Post action.

## Batch 5 — Validation and documentation

- Validate each batch with E2E typecheck and focused isolated-stack browser runs. Run backend/architecture checks for adapters, ownership, recovery state and migrations, and frontend checks for changed UI behavior.
- Test meaningful partial failures and concurrent submission/state transitions; avoid tests that merely reproduce implementation details.
- After integration, run the complete E2E suite, including all 47 existing tests, with no blanket retries or new skips. Preserve report, generation and scheduling fixture behavior.
- Run `graphify update .` after code changes. Update checklist, migration coverage and E2E README with implemented mappings and actual validation results. Mark J21/J25 complete only after their required assertions pass.
- Commit and push meaningful validated batches on `test/e2e-migration-journeys`. Stage only relevant source, fixtures, migrations and docs. Exclude local work, credentials, browser evidence and reports.

## Optional real sandbox smoke tests

Separate opt-in command/configuration, excluded from ordinary local/CI runs. Real credentials come from ignored environment/secret storage and never from committed fixtures. Use explicit repository/ticket allowlists and unique test markers.

GitHub: use the existing disposable workflow to dispatch through Testsaurus UI, run a tiny deterministic mixed-result suite, ingest via a narrowly scoped test-owned API key, verify linkage/results and perform one native failed-jobs rerun. Confirm the runner can reach the Testsaurus callback URL before execution. If it cannot, document the connectivity prerequisite; fixture success does not establish real callback reachability.

Jira: reuse one dedicated existing issue for both content-fetch and evidence-delivery smoke tests. Fetch through the existing Jira-backed UI and assert its content against a read-only API baseline. Post a uniquely marked comment and small owned attachment through Testsaurus UI, then verify the comment by read-back and attachment by exact-byte download. Leave the issue and its original content in place.

### Jira cleanup hook

- Register a Playwright `afterEach` hook (or equivalent fixture teardown in `finally`) before creating provider data. Run it after passing and failed tests, including partial attachment delivery or comment rejection. Exercise this same cleanup contract against the fake Jira server.
- Record every returned comment and attachment ID immediately in a test-owned resource ledger, including uploads accepted before a later failure. Use a unique invocation/attempt marker in comment text and attachment filenames. Capture baseline IDs on the dedicated issue before the test; serialize live tests using that issue.
- Delete each recorded test-created comment and attachment directly through the Jira API during teardown. Cleanup is harness behavior, not a new production delete feature. Attempt all deletions even if one fails; an already absent resource is a successful cleanup outcome.
- Read back after cleanup to confirm those IDs are gone and baseline comments/attachments still exist. Never delete all comments or all attachments on the issue, and never delete the issue itself.
- If a response is lost, discover candidates by exact invocation marker on the allowlisted issue and verify test ownership before deletion; do not infer ownership solely from being newer than the baseline. Keep an ignored, credential-free ledger for recovery after an interrupted worker/process, because ordinary hooks cannot run after a hard kill.
- Missing create/read/delete permissions are a real-smoke preflight failure. Cleanup failures fail the smoke run and report remaining owned IDs for targeted recovery; do not silently leave residue or mask the original test failure. Use bounded cleanup retries for transient provider errors.

Outstanding setup details: repository URL, workflow path, branch, Jira base URL/version/test issue, runner-to-Testsaurus connectivity and sandbox cleanup permissions. No secrets should be shared in chat. Optional live smoke results are reported separately from fixture gate results; lack of sandbox connectivity does not imply fixture coverage is live-provider validation.

## Contract references

- [GitHub workflow run APIs](https://docs.github.com/en/rest/actions/workflow-runs): native failed-jobs rerun, cancellation and attempt/status contracts.
- [Jira Data Center issue APIs](https://developer.atlassian.com/server/jira/platform/rest/v10000/api-group-issue/): issue comments and multipart attachments. Match the actual sandbox Jira version before live execution.
- [Credential custody](../../architecture/credential-custody-contract.md) and [job-plan dispatch ownership](../../architecture/job-plan-dispatch-contract.md).
- [Journey checklist](2026-11-05-e2e-scenario-checklist.md).
