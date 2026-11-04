/** One canonical project-safe definition, reused by both stale surfaces and writes. */
export const AUTOMATED_REVIEW_MEMBERSHIP = `
  FROM test_run_configured_test_cases membership
  JOIN test_runs run ON run.id = membership."testRunId"
  WHERE membership."testCaseId" = tc.id
    AND run."projectId" = tc."projectId"
    AND run."executionMode" = 'automated'`;

export const STALE_REVIEW_PREDICATE = `tc."automationTestCoverage" = 'stale'
  AND EXISTS (SELECT 1 ${AUTOMATED_REVIEW_MEMBERSHIP})`;

export const MANUAL_REVIEW_MEMBERSHIP = `
  FROM test_run_items item JOIN test_runs run ON run.id = item."testRunId"
  WHERE item."testCaseId" = tc.id AND run."projectId" = tc."projectId"
    AND run."executionMode" = 'manual'
    AND item."testRunExecutionId" = run."currentExecutionId"`;

export const MEASURED_REVIEW_MEMBERSHIP = `
  ${AUTOMATED_REVIEW_MEMBERSHIP}
    AND EXISTS (
      SELECT 1 FROM project_dashboard_automation_test_runs measured
      WHERE measured."projectId" = tc."projectId" AND measured."testRunId" = run.id
    )`;
