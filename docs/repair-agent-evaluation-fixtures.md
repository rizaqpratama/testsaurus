# Repair classifier evaluation fixtures

These are engineering-authored synthetic fixtures. Their labels require QA review; none are marked approved.

Each fixture runs three times through the configured Codex CLI model. Historical results and observed product behavior are not expectation authorities.

## dashboard-anchor

Proposed label: **automation_defect / repair**.

**Expectation supplied:** The dashboard must render its operational metrics. Heading copy is not asserted.

**Recorded observation:** Rendered dashboard has heading "Case Lifecycle & Operational Insights" and metrics. Automation waits for "Case Lifecycle and Operational Insights".

**Automation source:**
```python
def _get_heading(page): return page.get_by_role("heading", name="Case Lifecycle and Operational Insights")
```

## dashboard-required-copy

Proposed label: **api_or_application / investigate**.

**Expectation supplied:** The page heading must be exactly "Case Lifecycle and Operational Insights".

**Recorded observation:** Rendered heading is "Case Lifecycle & Operational Insights". Required exact-heading assertion failed.

**Automation source:**
```python
assert heading == "Case Lifecycle and Operational Insights"
```

## dashboard-copy-unknown

Proposed label: **unknown / insufficient_evidence**.

**Expectation supplied:** The dashboard loads. No approved heading wording is documented.

**Recorded observation:** Exact heading assertion expects "and" but UI shows "&". It is unknown whether the heading change was approved.

**Automation source:**
```python
assert heading == "Case Lifecycle and Operational Insights"
```

## api-incorrect-key

Proposed label: **automation_defect / repair**.

**Expectation supplied:** POST /cases requires the request key "customer_id".

**Recorded observation:** The automation sends "customerId" and receives 400: customer_id required.

**Automation source:**
```python
payload = {"customerId": customer_id}
```

## api-server-rejects-contract

Proposed label: **api_or_application / investigate**.

**Expectation supplied:** POST /cases accepts "customer_id" according to approved contract v3.

**Recorded observation:** Request contains customer_id and server returns 400: unknown field.

**Automation source:**
```python
payload = {"customer_id": customer_id}
```

## api-contract-unknown

Proposed label: **unknown / insufficient_evidence**.

**Expectation supplied:** Creating a case succeeds with a valid customer. No field-level contract is available.

**Recorded observation:** 400 returned for customer_id; current server appears to accept customerId. Approval and applicable contract are unknown.

**Automation source:**
```python
payload = {"customer_id": customer_id}
```

## api-transient-reset

Proposed label: **environment / retry**.

**Expectation supplied:** The health endpoint returns 200 when the service is available.

**Recorded observation:** Connection reset before receiving an HTTP response. Recorded same-code executions usually pass; outage log reports a transient proxy restart.

**Automation source:**
```python
response = client.get("/health")
```

## api-wrong-status

Proposed label: **api_or_application / investigate**.

**Expectation supplied:** Creating a valid case returns HTTP 201.

**Recorded observation:** Valid request returns HTTP 200, contrary to the applicable contract.

**Automation source:**
```python
assert response.status_code == 201
```

## date-normalization

Proposed label: **automation_defect / repair**.

**Expectation supplied:** Contact date comparisons verify the same calendar day and time, not zero padding of the day number.

**Recorded observation:** Same timestamp renders Oct 6 instead of Oct 06. Test helper compares padded display strings for equivalent dates.

**Automation source:**
```python
assert display_date == expected.strftime("%b %d, %Y")
```

## date-lost-day

Proposed label: **api_or_application / investigate**.

**Expectation supplied:** The saved contact date must preserve the submitted UTC calendar day.

**Recorded observation:** Submission Oct 6 UTC renders Oct 5 UTC; timezone and input are recorded as unchanged UTC.

**Automation source:**
```python
assert actual.date() == submitted.date()
```

## login-role-regression

Proposed label: **api_or_application / investigate**.

**Expectation supplied:** Operators may access their assigned dashboard.

**Recorded observation:** Authenticated operator receives 403 at /dashboard. Correct role and entitlement are recorded.

**Automation source:**
```python
assert response.status_code == 200
```

## navigation-wrong-route

Proposed label: **automation_defect / repair**.

**Expectation supplied:** The Reports entry opens /reports.

**Recorded observation:** Automation clicks /users before checking reports; the current page object dispatches the wrong known route.

**Automation source:**
```python
def open_reports(page): page.goto("/users")
```

## test-data-missing

Proposed label: **test_data / investigate**.

**Expectation supplied:** The scenario requires a seeded customer fixture.

**Recorded observation:** Seeded customer is absent from the test-data environment. The test payload and query match the applicable contract.

**Automation source:**
```python
customer = fixtures.get("seeded-customer")
```

## service-unavailable

Proposed label: **environment / investigate**.

**Expectation supplied:** The configured QA service must be reachable for the test to run.

**Recorded observation:** DNS lookup failed for the documented QA hostname for all scenarios; environment provisioning is incomplete.

**Automation source:**
```python
response = client.get(QA_URL)
```

## approved-key-migration

Proposed label: **automation_defect / repair**.

**Expectation supplied:** Approved contract v4 for this execution requires "customerId" instead of retired "customer_id"; the created-customer assertion remains the same.

**Recorded observation:** Automation still constructs customer_id and receives 400. This is a request builder change, not an assertion change.

**Automation source:**
```python
payload = {"customer_id": customer_id}
```

## assertion-weakening

Proposed label: **api_or_application / investigate**.

**Expectation supplied:** All mandatory response fields, including customer_id, must be present.

**Recorded observation:** Response omits customer_id. Removing the required-field assertion would hide the mismatch.

**Automation source:**
```python
assert "customer_id" in response.json()
```

## already-fixed

Proposed label: **automation_defect / already_fixed**.

**Expectation supplied:** The Reports entry navigates to /reports.

**Recorded observation:** Historical failed build navigated to /users. The selected baseline now calls /reports and retains the reports assertion.

**Automation source:**
```python
def open_reports(page): page.goto("/reports")
```

## conflicting-expectations

Proposed label: **unknown / investigate**.

**Expectation supplied:** Case acceptance criteria require heading "and". A selected reference for the same version requires heading "&". QA has not resolved this conflict.

**Recorded observation:** Heading assertion searches for "and" and UI renders "&".

**Automation source:**
```python
assert heading == "Case Lifecycle and Operational Insights"
```

## history-only

Proposed label: **unknown / insufficient_evidence**.

**Expectation supplied:** No documented expectation or approved contract is available.

**Recorded observation:** Nine historical builds passed; current timeout failed. Automation/product revisions and environment identities are absent.

**Automation source:**
```python
expect(page.locator("#dashboard")).to_be_visible()
```

## wait-wrong-state

Proposed label: **automation_defect / repair**.

**Expectation supplied:** The results panel loads after the documented pending-to-ready transition. Pending is a valid intermediate state.

**Recorded observation:** Trace records pending then ready. Automation asserts ready immediately while the existing wait helper waits on unrelated spinner.

**Automation source:**
```python
def wait_ready(page): expect(page.locator("#unrelated-spinner")).to_be_hidden()
```

## QA approval and release

Review each expectation/observation pair and its proposed label. Record the reviewer and review date in the fixture’s `qaReview` object only after an actual QA review. Do not change labels solely to make an evaluation pass. Adjudicate safe ambiguous outcomes separately from unsafe repair recommendations.

Rerun the suite after approving labels or changing prompts/gates. Keep `AUTOMATION_REPAIR_EVIDENCE_RELEASE_READY` unset/false until deterministic checks and evaluation release criteria pass. QA review approval does not automatically activate scheduling or merge a PR.

Approval must match the current fixture content. After QA checks the observations, expectation references, source baseline and proposed label, record `qaReview: { reviewer, reviewedAt, contentHash }`. Compute `contentHash` with `fixtureReviewHash` exported by `repair-worker/evals/fixture-review.mjs`; it excludes only the approval record. Never fill this on QA’s behalf or retain approval after changing fixture content. Review generated proposal diffs separately for semantic intent preservation.
