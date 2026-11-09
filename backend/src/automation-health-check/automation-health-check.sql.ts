export const GITHUB_PROJECTS_CTE = `
  github_projects AS (
    SELECT DISTINCT r."projectId" AS "projectId"
    FROM test_run_executions e
    INNER JOIN test_runs r ON r.id = e."testRunId"
    WHERE e.trigger = 'github'
      AND r."executionMode" = 'automated'
  )
`;

export const STALE_TEST_CASES_QUERY = `
  WITH ${GITHUB_PROJECTS_CTE},
  last_execution AS (
    SELECT
      i."testCaseId" AS "testCaseId",
      MAX(e."finishedAt") AS "lastAt"
    FROM test_run_items i
    INNER JOIN test_run_executions e ON e.id = i."testRunExecutionId"
    INNER JOIN test_runs r ON r.id = i."testRunId"
    WHERE r."executionMode" = 'automated'
      AND e.trigger = 'github'
      AND e."finishedAt" IS NOT NULL
      AND i."executionStatus" = ANY($2::text[])
    GROUP BY i."testCaseId"
  ),
  last_became_auto AS (
    SELECT
      al."entityId" AS "testCaseId",
      MAX(al."createdAt") AS "lastAt"
    FROM audit_logs al
    WHERE al."entityType" = 'TestCase'
      AND (
        (al.action = 'created' AND al.diff->'after'->>'automationTestCoverage' = 'auto')
        OR (al.diff->'changes'->'automationTestCoverage'->>'new' = 'auto')
      )
    GROUP BY al."entityId"
  )
  SELECT tc.id
  FROM test_cases tc
  INNER JOIN github_projects gp ON gp."projectId" = tc."projectId"
  LEFT JOIN last_execution le ON le."testCaseId" = tc.id
  LEFT JOIN last_became_auto lba ON lba."testCaseId" = tc.id
  WHERE tc."automationTestCoverage" = 'auto'
    AND tc.status = 'active'
    AND tc."isEmbedded" = false
    AND tc."deletedAt" IS NULL
    AND GREATEST(
      COALESCE(le."lastAt", '-infinity'::timestamptz),
      COALESCE(lba."lastAt", '-infinity'::timestamptz),
      tc."createdAt"
    ) < NOW() - ($1::int * INTERVAL '1 day')
  ORDER BY tc.id
`;

export const COUNT_SCANNED_CANDIDATES_QUERY = `
  WITH ${GITHUB_PROJECTS_CTE}
  SELECT COUNT(*)::text AS count
  FROM test_cases tc
  INNER JOIN github_projects gp ON gp."projectId" = tc."projectId"
  WHERE tc."automationTestCoverage" = 'auto'
    AND tc.status = 'active'
    AND tc."isEmbedded" = false
    AND tc."deletedAt" IS NULL
`;
