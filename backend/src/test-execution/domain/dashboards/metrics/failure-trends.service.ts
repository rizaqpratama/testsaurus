import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  executionPeriodBounds,
  type ExecutionPeriod,
  type ExecutionPeriodBounds,
  type FailureRankingSort,
  type FailureTrendConfig,
  type FailureTrendContributor,
  type FailureTrendContributors,
  type FailureTrendDay,
  type FailureTrendSeries,
  type RecurringFailureRanking,
  type RecurringFailureRow,
} from '@testsaurus/shared';
import { DataSource, EntityManager } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../../../../test-management/public/catalog-review.facade';
import { QUALIFYING_SCENARIO_OUTCOME_SQL, TERMINAL_AUTOMATED_EXECUTION_SQL } from './scenario-execution-policy';
import { TestCaseHealthService } from './test-case-health.service';

// This selector deliberately shares terminal-build and canonical scenario identity
// rules with Health, while leaving Health's current auto-case and last-N policy out.
export const QUALIFYING_EXECUTION_EVIDENCE = `
  SELECT item.id AS "itemId", item."testCaseId", item."tcRefId", item."snapshotTitle" AS title,
    CASE WHEN item."outlineIdx" IS NULL THEN 'normal'
      ELSE md5(COALESCE(item."snapshotSteps"->>'rawContent', '')) END AS "sourceFingerprint",
    item."executionStatus" AS outcome, execution.id AS "executionId",
    execution."executionIndex", execution."finishedAt", execution."githubWorkflowUrl" AS "externalUrl",
    run.id AS "runId", run.name AS "runName"
  FROM test_run_items item
  JOIN test_run_executions execution ON execution.id = item."testRunExecutionId"
  JOIN test_runs run ON run.id = execution."testRunId" AND run.id = item."testRunId"
  JOIN jsonb_to_recordset($1::jsonb->'cases') tc(id integer) ON tc.id = item."testCaseId"
  WHERE run."projectId" = ($1::jsonb->>'projectId')::int AND ${TERMINAL_AUTOMATED_EXECUTION_SQL}
    AND execution."finishedAt" >= $2 AND execution."finishedAt" < $3
    AND item."tcRefId" IS NOT NULL
    AND ${QUALIFYING_SCENARIO_OUTCOME_SQL}
`;
type CountRow = { passedCount: string; failedCount: string; errorCount: string };
type EvidenceRow = {
  itemId: number; testCaseId: number; tcRefId: string; title: string | null;
  sourceFingerprint: string; outcome: 'passed' | 'failed' | 'error';
  executionId: number; executionIndex: number; finishedAt: Date; externalUrl: string | null;
  runId: number; runName: string;
};
const toCount = (value: unknown) => Number(value ?? 0);
const percentage = (failed: number, error: number, passed: number) => {
  const total = passed + failed + error;
  return total ? (failed + error) / total * 100 : null;
};
const iso = (value: Date | string) => new Date(value).toISOString();

export function parseFailureTrendConfig(value: Record<string, unknown>, ranking: boolean): FailureTrendConfig {
  if (!value || typeof value !== 'object' || Object.keys(value).some((key) => key !== 'period' && !(ranking && key === 'sortBy')))
    throw new BadRequestException('Unsupported Failure Trends configuration');
  try { executionPeriodBounds(value.period as ExecutionPeriod); }
  catch (error) { throw new BadRequestException((error as Error).message); }
  if (ranking && value.sortBy !== undefined && value.sortBy !== 'failure_count' && value.sortBy !== 'failure_percentage')
    throw new BadRequestException('Invalid recurring-failure sort');
  return { period: value.period as ExecutionPeriod, ...(ranking ? { sortBy: (value.sortBy ?? 'failure_count') as FailureRankingSort } : {}) };
}

@Injectable()
export class FailureTrendsService {
  constructor(private readonly db: DataSource, private readonly health: TestCaseHealthService, private readonly catalog: CatalogReviewFacade, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes) {}
  private async evidenceInput(projectId: number): Promise<string> {
    const ids = await this.catalog.projectCaseIds(projectId, this.scopes.current()!);
    return JSON.stringify({ projectId, cases: ids.map(id => ({ id })) });
  }

  private async ambiguousCount(manager: EntityManager, projectId: number, bounds: ExecutionPeriodBounds): Promise<number> {
    const rows = await manager.query(`
      SELECT COUNT(*) AS count FROM test_run_items item
      JOIN test_run_executions execution ON execution.id = item."testRunExecutionId"
      JOIN test_runs run ON run.id = execution."testRunId" AND run.id = item."testRunId"
      WHERE run."projectId" = $1 AND ${TERMINAL_AUTOMATED_EXECUTION_SQL}
        AND execution."finishedAt" >= $2 AND execution."finishedAt" < $3
        AND item."tcRefId" IS NULL AND item."parentOutlineId" IS NULL
        AND ${QUALIFYING_SCENARIO_OUTCOME_SQL}
        AND NOT EXISTS (SELECT 1 FROM test_run_items child WHERE child."parentOutlineId" = item.id)
    `, [projectId, bounds.from, bounds.to]);
    return toCount(rows[0]?.count);
  }

  async trend(projectId: number, period: ExecutionPeriod): Promise<FailureTrendSeries> {
    const evaluatedAt = new Date().toISOString();
    const bounds = executionPeriodBounds(period, new Date(evaluatedAt));
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const evidence = await this.evidenceInput(projectId);
      const raw: Array<{ day: string } & CountRow> = await manager.query(`
        WITH evidence AS (${QUALIFYING_EXECUTION_EVIDENCE})
        SELECT to_char("finishedAt", 'YYYY-MM-DD') AS day,
          COUNT(*) FILTER (WHERE outcome = 'passed') AS "passedCount",
          COUNT(*) FILTER (WHERE outcome = 'failed') AS "failedCount",
          COUNT(*) FILTER (WHERE outcome = 'error') AS "errorCount"
        FROM evidence GROUP BY 1 ORDER BY 1
      `, [evidence, bounds.from, bounds.to]);
      const byDay = new Map(raw.map((row) => [row.day, row]));
      const days: FailureTrendDay[] = [];
      const start = new Date(bounds.from).getTime();
      const end = new Date(bounds.to).getTime();
      const firstDay = Math.floor(start / 86_400_000) * 86_400_000;
      for (let day = firstDay; day < end; day += 86_400_000) {
        const key = new Date(day).toISOString().slice(0, 10);
        const row = byDay.get(key);
        const passedCount = toCount(row?.passedCount), failedCount = toCount(row?.failedCount), errorCount = toCount(row?.errorCount);
        days.push({ day: key, passedCount, failedCount, errorCount,
          qualifyingCount: passedCount + failedCount + errorCount,
          failureCount: failedCount + errorCount,
          failurePercentage: percentage(failedCount, errorCount, passedCount) });
      }
      return { period: bounds, evaluatedAt, days, excludedAmbiguousCount: await this.ambiguousCount(manager, projectId, bounds) };
    });
  }

  private async rankingRows(manager: EntityManager, projectId: number, bounds: ExecutionPeriodBounds, sortBy: FailureRankingSort, page: number, limit: number): Promise<{ total: number; rows: RecurringFailureRow[] }> {
    const evidence = await this.evidenceInput(projectId);
    const grouped = `WITH evidence AS (${QUALIFYING_EXECUTION_EVIDENCE}), grouped AS (
      SELECT "testCaseId", "tcRefId", "sourceFingerprint",
        (array_agg(title ORDER BY "finishedAt" DESC, "itemId" DESC))[1] AS title,
        COUNT(*) FILTER (WHERE outcome = 'passed') AS "passedCount",
        COUNT(*) FILTER (WHERE outcome = 'failed') AS "failedCount",
        COUNT(*) FILTER (WHERE outcome = 'error') AS "errorCount",
        MAX("finishedAt") FILTER (WHERE outcome IN ('failed', 'error')) AS "latestFailureAt"
      FROM evidence GROUP BY "testCaseId", "tcRefId", "sourceFingerprint"
      HAVING COUNT(*) FILTER (WHERE outcome IN ('failed', 'error')) >= 2
    )`;
    const totals = await manager.query(`${grouped} SELECT COUNT(*) AS total FROM grouped`, [evidence, bounds.from, bounds.to]);
    const sort = sortBy === 'failure_percentage'
      ? '(("failedCount" + "errorCount")::numeric / ("passedCount" + "failedCount" + "errorCount")) DESC, ("failedCount" + "errorCount") DESC'
      : '("failedCount" + "errorCount") DESC, (("failedCount" + "errorCount")::numeric / ("passedCount" + "failedCount" + "errorCount")) DESC';
    const raw: Array<{ testCaseId: number; tcRefId: string; sourceFingerprint: string; title: string | null; latestFailureAt: Date } & CountRow> = await manager.query(`
      ${grouped} SELECT * FROM grouped ORDER BY ${sort}, "testCaseId" ASC, "tcRefId" ASC, "sourceFingerprint" ASC LIMIT $4 OFFSET $5
    `, [evidence, bounds.from, bounds.to, limit, (page - 1) * limit]);
    return { total: toCount(totals[0]?.total), rows: raw.map((row) => {
      const passedCount = toCount(row.passedCount), failedCount = toCount(row.failedCount), errorCount = toCount(row.errorCount);
      return { key: `${row.testCaseId}:${row.tcRefId}:${row.sourceFingerprint}`,
        testCaseId: Number(row.testCaseId), tcRefId: row.tcRefId, title: row.title ?? row.tcRefId,
        sourceFingerprint: row.sourceFingerprint, passedCount, failedCount, errorCount,
        qualifyingCount: passedCount + failedCount + errorCount, failureCount: failedCount + errorCount,
        failurePercentage: percentage(failedCount, errorCount, passedCount)!,
        latestFailureAt: iso(row.latestFailureAt), currentHealth: 'not_applicable' };
    }) };
  }

  async ranking(projectId: number, period: ExecutionPeriod, sortBy: FailureRankingSort = 'failure_count', page = 1, limit = 10): Promise<RecurringFailureRanking> {
    if (!['failure_count', 'failure_percentage'].includes(sortBy) || !Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50)
      throw new BadRequestException('Invalid ranking sort or page');
    const evaluatedAt = new Date().toISOString();
    const bounds = executionPeriodBounds(period, new Date(evaluatedAt));
    const result = await this.db.transaction('REPEATABLE READ', async (manager) => ({
      ...await this.rankingRows(manager, projectId, bounds, sortBy, page, limit),
      excludedAmbiguousCount: await this.ambiguousCount(manager, projectId, bounds),
    }));
    if (result.rows.length) {
      const current = await this.health.currentStates(projectId);
      const states = new Map(current.filter((row) => row.tcRefId).map((row) => [`${row.testCaseId}:${row.tcRefId}:${row.sourceFingerprint}`, row.state]));
      for (const row of result.rows) row.currentHealth = states.get(row.key) ?? 'not_applicable';
    }
    return { period: bounds, evaluatedAt, sortBy, page, limit, total: result.total, rows: result.rows, excludedAmbiguousCount: result.excludedAmbiguousCount };
  }

  async contributors(projectId: number, bounds: ExecutionPeriodBounds, day: string | null, scenarioKey: string | null, page: number, limit: number): Promise<FailureTrendContributors> {
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50 ||
        (day === null) === (scenarioKey === null) ||
        (day !== null && !/^\d{4}-\d{2}-\d{2}$/.test(day)) ||
        (scenarioKey !== null && (scenarioKey.length > 300 || !/^\d+:.+:[0-9a-f]{32}$|^\d+:.+:normal$/.test(scenarioKey))))
      throw new BadRequestException('Invalid contributor selection or page');
    let period: ExecutionPeriodBounds;
    try { period = executionPeriodBounds({ kind: 'custom', ...bounds }); }
    catch (error) { throw new BadRequestException((error as Error).message); }
    const filter = day !== null ? `to_char("finishedAt", 'YYYY-MM-DD') = $4` : `("testCaseId"::text || ':' || "tcRefId" || ':' || "sourceFingerprint") = $4`;
    const selected = day ?? scenarioKey!;
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const evidence = await this.evidenceInput(projectId);
      const cte = `WITH evidence AS (${QUALIFYING_EXECUTION_EVIDENCE})`;
      const totals = await manager.query(`${cte} SELECT COUNT(*) AS total FROM evidence WHERE ${filter}`, [evidence, period.from, period.to, selected]);
      const raw: EvidenceRow[] = await manager.query(`${cte} SELECT * FROM evidence WHERE ${filter} ORDER BY "finishedAt" DESC, "executionId" DESC, "itemId" DESC LIMIT $5 OFFSET $6`, [evidence, period.from, period.to, selected, limit, (page - 1) * limit]);
      const rows: FailureTrendContributor[] = raw.map((row) => ({
        itemId: Number(row.itemId), runId: Number(row.runId), runName: row.runName,
        executionId: Number(row.executionId), executionIndex: Number(row.executionIndex), finishedAt: iso(row.finishedAt),
        outcome: row.outcome, testCaseId: Number(row.testCaseId), tcRefId: row.tcRefId,
        title: row.title ?? row.tcRefId,
        externalUrl: /^https:\/\//i.test(row.externalUrl ?? '') ? row.externalUrl : null,
      }));
      return { period, evaluatedAt: new Date().toISOString(), day, scenarioKey, page, limit, total: toCount(totals[0]?.total), rows };
    });
  }
}
