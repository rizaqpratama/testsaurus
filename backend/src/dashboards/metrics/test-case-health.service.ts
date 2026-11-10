import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { DataSource } from 'typeorm';
import {
  TEST_CASE_HEALTH_DEFAULTS,
  TEST_CASE_HEALTH_LIMITS,
  TEST_CASE_HEALTH_VERSION,
  type TestCaseHealthConfig,
  type TestCaseHealthEvidence,
  type TestCaseHealthOutcome,
  type TestCaseHealthPage,
  type TestCaseHealthScenario,
  type TestCaseHealthState,
  type TestCaseHealthSummary,
} from '@testsaurus/shared';
import { expandScenarioOutline, ScenarioOutlineExpansionError } from '../../common/gherkin.utils';
import { buildRowTcRefId, normalizeSourceRefId } from '../../test-runs/test-run-reference';
import { TestCase } from '../../test-cases/test-case.entity';
import { TERMINAL_AUTOMATED_EXECUTION_SQL } from './scenario-execution-policy';

type SourceCase = Pick<TestCase, 'id' | 'refId' | 'title' | 'content'>;
type HistoryRow = {
  testCaseId: number;
  tcRefId: string;
  snapshotSteps: { rawContent?: string } | null;
  itemId: number;
  runId: number;
  runName: string;
  executionId: number;
  executionIndex: number;
  finishedAt: Date;
  outcome: string;
  externalUrl: string | null;
  excludedCount: string;
};
const states: TestCaseHealthState[] = ['healthy', 'flaky', 'failing', 'unknown'];
const outcomes = new Set(['passed', 'failed', 'error']);

export function parseHealthConfig(value: Record<string, unknown>): TestCaseHealthConfig {
  if (Object.keys(value).some((key) => key !== 'historyWindowSize' && key !== 'recencyDays'))
    throw new BadRequestException('Unsupported Test Case Health configuration');
  const historyWindowSize = value.historyWindowSize ?? TEST_CASE_HEALTH_DEFAULTS.historyWindowSize;
  const recencyDays = value.recencyDays ?? TEST_CASE_HEALTH_DEFAULTS.recencyDays;
  if (!Number.isInteger(historyWindowSize) || Number(historyWindowSize) < 1 || Number(historyWindowSize) > TEST_CASE_HEALTH_LIMITS.historyWindowSize)
    throw new BadRequestException('History window must be between 1 and 50');
  if (!Number.isInteger(recencyDays) || Number(recencyDays) < 1 || Number(recencyDays) > TEST_CASE_HEALTH_LIMITS.recencyDays)
    throw new BadRequestException('Recency must be between 1 and 365 days');
  return { historyWindowSize: Number(historyWindowSize), recencyDays: Number(recencyDays) };
}

export function classifyHealth(evidence: TestCaseHealthEvidence[]): Pick<TestCaseHealthScenario, 'state' | 'passedCount' | 'sampleCount' | 'passRate' | 'latestOutcome' | 'lastExecutionAt'> {
  const sampleCount = evidence.length;
  const passedCount = evidence.filter((item) => item.outcome === 'passed').length;
  const passRate = sampleCount ? passedCount / sampleCount * 100 : null;
  return {
    state: passRate === null ? 'unknown' : passRate >= 90 ? 'healthy' : passRate >= 50 ? 'flaky' : 'failing',
    passedCount,
    sampleCount,
    passRate,
    latestOutcome: evidence[0]?.outcome ?? null,
    lastExecutionAt: evidence[0]?.finishedAt ?? null,
  };
}

function sourceScenarios(testCases: SourceCase[]): TestCaseHealthScenario[] {
  const result: TestCaseHealthScenario[] = [];
  for (const testCase of testCases) {
    let refId: string | null = null;
    try { refId = normalizeSourceRefId(testCase.refId); } catch { /* legacy invalid reference stays unknown */ }
    let expanded;
    try { expanded = expandScenarioOutline(testCase.content ?? ''); }
    catch (error) {
      if (!(error instanceof ScenarioOutlineExpansionError)) throw error;
      expanded = null;
      refId = null;
    }
    const rows = expanded ? expanded.rows.map((row) => ({
      tcRefId: refId ? buildRowTcRefId(refId, row.outlineIdx) : null,
      title: row.title,
      rawContent: row.rawContent,
      key: `${testCase.id}#${row.outlineIdx}`,
    })) : [{ tcRefId: refId, title: testCase.title, rawContent: null, key: String(testCase.id) }];
    for (const row of rows) result.push({
      key: row.key,
      testCaseId: testCase.id,
      tcRefId: row.tcRefId,
      sourceFingerprint: row.rawContent ? createHash('md5').update(row.rawContent).digest('hex') : 'normal',
      title: row.title,
      state: 'unknown',
      reason: row.tcRefId ? 'never_run' : 'identity_missing',
      passedCount: 0,
      sampleCount: 0,
      passRate: null,
      latestOutcome: null,
      lastExecutionAt: null,
      excludedCount: 0,
      evidence: [],
      ...({ rawContent: row.rawContent }),
    });
  }
  return result;
}

@Injectable()
export class TestCaseHealthService {
  constructor(private readonly db: DataSource) {}

  private async calculate(projectId: number, config: TestCaseHealthConfig, at: Date) {
    const from = new Date(at.getTime() - config.recencyDays * 86_400_000);
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const testCases = await manager.getRepository(TestCase).find({
        select: ['id', 'refId', 'title', 'content'],
        where: { projectId, automationTestCoverage: 'auto', status: 'active', isEmbedded: false },
        order: { id: 'ASC' },
      });
      const scenarios = sourceScenarios(testCases);
      if (!scenarios.length) return scenarios;
      // Rank finished automated outcomes per source and row reference in SQL. A bounded
      // top-N is returned for every scenario; skipped/other activity is counted separately.
      const rows: HistoryRow[] = await manager.query(`
        WITH recent AS (
          SELECT item."testCaseId", item."tcRefId", item."snapshotSteps", item.id AS "itemId",
            run.id AS "runId", run.name AS "runName", execution.id AS "executionId",
            execution."executionIndex", execution."finishedAt", item."executionStatus" AS outcome,
            execution."githubWorkflowUrl" AS "externalUrl",
            ROW_NUMBER() OVER (
              PARTITION BY item."testCaseId", item."tcRefId",
                (item."executionStatus" IN ('passed', 'failed', 'error'))
              ORDER BY execution."finishedAt" DESC, execution.id DESC, item.id DESC
            ) AS rank,
            COUNT(*) FILTER (WHERE item."executionStatus" NOT IN ('passed', 'failed', 'error')) OVER (
              PARTITION BY item."testCaseId", item."tcRefId"
            ) AS "excludedCount"
          FROM test_run_items item
          JOIN jsonb_to_recordset($5::jsonb) AS current("testCaseId" integer, "tcRefId" text, "rawContent" text)
            ON current."testCaseId" = item."testCaseId" AND current."tcRefId" = item."tcRefId"
            AND (current."rawContent" IS NULL OR item."snapshotSteps"->>'rawContent' = current."rawContent")
          JOIN test_run_executions execution ON execution.id = item."testRunExecutionId"
          JOIN test_runs run ON run.id = execution."testRunId" AND run.id = item."testRunId"
          JOIN test_cases tc ON tc.id = item."testCaseId" AND tc."projectId" = run."projectId"
          WHERE run."projectId" = $1 AND tc."automationTestCoverage" = 'auto'
            AND tc.status = 'active' AND tc."isEmbedded" = false AND tc."deletedAt" IS NULL
            AND ${TERMINAL_AUTOMATED_EXECUTION_SQL}
            AND execution."finishedAt" >= $2 AND execution."finishedAt" <= $3
            AND item."tcRefId" IS NOT NULL
        )
        SELECT * FROM recent WHERE (outcome IN ('passed', 'failed', 'error') AND rank <= $4)
          OR (outcome NOT IN ('passed', 'failed', 'error') AND rank = 1)
        ORDER BY "finishedAt" DESC, "executionId" DESC, "itemId" DESC
      `, [projectId, from, at, config.historyWindowSize, JSON.stringify(scenarios.filter((scenario) => scenario.tcRefId).map((scenario) => ({
        testCaseId: scenario.testCaseId, tcRefId: scenario.tcRefId,
        rawContent: (scenario as TestCaseHealthScenario & { rawContent?: string | null }).rawContent ?? null,
      })))]);
      const byIdentity = new Map<string, HistoryRow[]>();
      for (const row of rows) {
        const key = `${row.testCaseId}:${row.tcRefId}`;
        const group = byIdentity.get(key) ?? [];
        group.push(row);
        byIdentity.set(key, group);
      }
      for (const scenario of scenarios) {
        if (!scenario.tcRefId) continue;
        const group = byIdentity.get(`${scenario.testCaseId}:${scenario.tcRefId}`) ?? [];
        const matching = group;
        scenario.excludedCount = matching.length ? Number(matching[0].excludedCount) : 0;
        scenario.evidence = matching.filter((row) => outcomes.has(row.outcome)).slice(0, config.historyWindowSize).map((row) => ({
          itemId: Number(row.itemId), runId: Number(row.runId), runName: row.runName,
          executionId: Number(row.executionId), executionIndex: Number(row.executionIndex),
          finishedAt: new Date(row.finishedAt).toISOString(), outcome: row.outcome as TestCaseHealthOutcome,
          externalUrl: /^https:\/\//i.test(row.externalUrl ?? '') ? row.externalUrl : null,
        }));
        Object.assign(scenario, classifyHealth(scenario.evidence));
        if (matching[0]) scenario.lastExecutionAt = new Date(matching[0].finishedAt).toISOString();
        if (scenario.evidence.length) scenario.reason = 'observed';
      }
      const unknown = scenarios.filter((scenario) => scenario.state === 'unknown' && scenario.tcRefId);
      if (unknown.length) {
        const identities = JSON.stringify(unknown.map((scenario) => ({
          testCaseId: scenario.testCaseId, tcRefId: scenario.tcRefId,
          rawContent: (scenario as TestCaseHealthScenario & { rawContent?: string | null }).rawContent ?? null,
        })));
        const prior: Array<{ testCaseId: number; tcRefId: string; finishedAt: Date }> = await manager.query(`
          SELECT DISTINCT ON (item."testCaseId", item."tcRefId") item."testCaseId", item."tcRefId", execution."finishedAt"
          FROM test_run_items item
          JOIN jsonb_to_recordset($2::jsonb) AS candidate("testCaseId" integer, "tcRefId" text, "rawContent" text)
            ON candidate."testCaseId" = item."testCaseId" AND candidate."tcRefId" = item."tcRefId"
            AND (candidate."rawContent" IS NULL OR item."snapshotSteps"->>'rawContent' = candidate."rawContent")
          JOIN test_run_executions execution ON execution.id = item."testRunExecutionId"
          JOIN test_runs run ON run.id = execution."testRunId" AND run.id = item."testRunId"
          WHERE run."projectId" = $1 AND ${TERMINAL_AUTOMATED_EXECUTION_SQL}
            AND execution."finishedAt" <= $3
          ORDER BY item."testCaseId", item."tcRefId", execution."finishedAt" DESC, execution.id DESC
        `, [projectId, identities, at]);
        const seen = new Map(prior.map((row) => [`${row.testCaseId}:${row.tcRefId}`, row]));
        for (const scenario of unknown) {
          if (scenario.excludedCount) scenario.reason = 'only_excluded_results';
          else if (seen.has(`${scenario.testCaseId}:${scenario.tcRefId}`)) scenario.reason = 'no_recent_results';
          if (!scenario.lastExecutionAt && seen.has(`${scenario.testCaseId}:${scenario.tcRefId}`))
            scenario.lastExecutionAt = new Date(seen.get(`${scenario.testCaseId}:${scenario.tcRefId}`)!.finishedAt).toISOString();
        }
      }
      return scenarios.map((scenario) => {
        const { rawContent: _rawContent, ...publicScenario } = scenario as TestCaseHealthScenario & { rawContent?: string | null };
        return publicScenario;
      });
    });
  }

  private summaryFor(scenarios: TestCaseHealthScenario[], config: TestCaseHealthConfig, at: Date): TestCaseHealthSummary {
    const counts = Object.fromEntries(states.map((state) => [state, scenarios.filter((scenario) => scenario.state === state).length])) as Record<TestCaseHealthState, number>;
    return { definitionVersion: TEST_CASE_HEALTH_VERSION, evaluatedAt: at.toISOString(), config, counts, totalScenarios: scenarios.length };
  }

  async summary(projectId: number, config: TestCaseHealthConfig): Promise<TestCaseHealthSummary> {
    const at = new Date();
    return this.summaryFor(await this.calculate(projectId, config, at), config, at);
  }

  async currentStates(projectId: number): Promise<TestCaseHealthScenario[]> {
    return this.calculate(projectId, TEST_CASE_HEALTH_DEFAULTS, new Date());
  }

  async page(projectId: number, config: TestCaseHealthConfig, state: TestCaseHealthState, search: string, page: number, limit: number, evaluatedAt?: string): Promise<TestCaseHealthPage> {
    if (!states.includes(state)) throw new BadRequestException('Invalid health state');
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > TEST_CASE_HEALTH_LIMITS.pageSize)
      throw new BadRequestException('Invalid page or limit');
    if (search.length > 120) throw new BadRequestException('Search is too long');
    const at = evaluatedAt ? new Date(evaluatedAt) : new Date();
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 1000 || at.getTime() < Date.now() - 86_400_000)
      throw new BadRequestException('Invalid evaluation time');
    const all = await this.calculate(projectId, config, at);
    const normalized = search.trim().toLocaleLowerCase();
    const matching = all.filter((scenario) => scenario.state === state && (!normalized || `${scenario.title} ${scenario.tcRefId ?? ''}`.toLocaleLowerCase().includes(normalized)));
    return { summary: this.summaryFor(all, config, at), state, search, page, limit, total: matching.length, scenarios: matching.slice((page - 1) * limit, page * limit) };
  }
}
