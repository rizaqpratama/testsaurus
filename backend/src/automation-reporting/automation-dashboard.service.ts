import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type {
  AutomationDashboard,
  AutomationDashboardCatalogCoverage,
  AutomationDashboardRange,
  AutomationDashboardSortBy,
} from '@testsaurus/shared';
import { TestCase } from '../test-cases/test-case.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import {
  collectExecutionRefs,
  computeCounts,
  computeErrorRate,
  computeHealthRows,
  computeTrend,
  type AutomationDashboardResultRow,
} from './automation-dashboard.aggregator';
import { QueryAutomationDashboardDto } from './dto/query-automation-dashboard.dto';

type RawDashboardRow = {
  status: string;
  testCaseId: string;
  title: string;
  tcRefId: string;
  executionId: string;
  executionIndex: string;
  finishedAt: Date;
  branch: string | null;
  testRunId: string;
  testRunName: string;
  testSuiteId: string | null;
  errorLog: string | null;
};

@Injectable()
export class AutomationDashboardService {
  constructor(
    @InjectRepository(TestRunItem) private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestCase) private readonly testCaseRepo: Repository<TestCase>,
    @InjectRepository(TestSuite) private readonly testSuiteRepo: Repository<TestSuite>,
  ) {}

  async getDashboard(projectId: number, query: QueryAutomationDashboardDto): Promise<AutomationDashboard> {
    const rangeDays: AutomationDashboardRange = query.range ?? 30;
    const sortBy: AutomationDashboardSortBy = query.sortBy ?? 'health';
    const branch = query.branch?.trim() || null;
    const q = query.q?.trim() || null;
    const testSuiteId = query.testSuiteId ?? null;
    const fromDate = new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000);

    const [rows, availableBranches, availableSuiteIds, catalogCoverage] = await Promise.all([
      this.loadResultRows(projectId, fromDate, testSuiteId, branch),
      this.loadAvailableBranches(projectId, fromDate),
      this.loadAvailableSuiteIds(projectId, fromDate),
      this.loadCatalogCoverage(projectId),
    ]);

    const counts = computeCounts(rows);
    const lastUpdatedAt = rows.reduce<Date | null>((latest, row) => {
      if (!latest || row.finishedAt > latest) return row.finishedAt;
      return latest;
    }, null);

    const suiteNameById = await this.loadSuiteNames(projectId, availableSuiteIds);

    return {
      rangeDays,
      filters: { testSuiteId, branch, q, sortBy },
      errorRate: computeErrorRate(counts),
      counts,
      lastUpdatedAt: lastUpdatedAt?.toISOString() ?? null,
      catalogCoverage,
      trend: computeTrend(rows),
      executions: collectExecutionRefs(rows),
      health: computeHealthRows(rows, q, sortBy),
      availableSuites: availableSuiteIds
        .map((id) => ({ id, name: suiteNameById.get(id) ?? `Suite #${id}` }))
        .sort((left, right) => left.name.localeCompare(right.name)),
      availableBranches: availableBranches.sort((left, right) => left.localeCompare(right)),
    };
  }

  private async loadResultRows(
    projectId: number,
    fromDate: Date,
    testSuiteId: number | null,
    branch: string | null,
  ): Promise<AutomationDashboardResultRow[]> {
    const qb = this.baseItemQuery(projectId, fromDate);
    if (testSuiteId) qb.andWhere('run.testSuiteId = :testSuiteId', { testSuiteId });
    if (branch) qb.andWhere('execution.branch = :branch', { branch });

    const raw = await qb.getRawMany<RawDashboardRow>();
    return raw.map((row) => this.mapRow(row));
  }

  private async loadAvailableBranches(projectId: number, fromDate: Date): Promise<string[]> {
    const raw = await this.baseItemQuery(projectId, fromDate)
      .select('DISTINCT execution.branch', 'branch')
      .andWhere('execution.branch IS NOT NULL')
      .andWhere("execution.branch <> ''")
      .getRawMany<{ branch: string }>();
    return raw.map((row) => row.branch).filter(Boolean);
  }

  private async loadAvailableSuiteIds(projectId: number, fromDate: Date): Promise<number[]> {
    const raw = await this.baseItemQuery(projectId, fromDate)
      .select('DISTINCT run.testSuiteId', 'testSuiteId')
      .andWhere('run.testSuiteId IS NOT NULL')
      .getRawMany<{ testSuiteId: string }>();
    return raw.map((row) => Number(row.testSuiteId)).filter((id) => Number.isFinite(id));
  }

  private async loadSuiteNames(projectId: number, suiteIds: number[]): Promise<Map<number, string>> {
    if (!suiteIds.length) return new Map();
    const suites = await this.testSuiteRepo.find({
      where: suiteIds.map((id) => ({ id, projectId })),
      select: ['id', 'name'],
    });
    return new Map(suites.map((suite) => [suite.id, suite.name]));
  }

  private baseItemQuery(projectId: number, fromDate: Date) {
    return this.itemRepo
      .createQueryBuilder('item')
      .innerJoin('item.execution', 'execution')
      .innerJoin('item.testRun', 'run')
      .select('item.executionStatus', 'status')
      .addSelect('item.testCaseId', 'testCaseId')
      .addSelect('item.snapshotTitle', 'title')
      .addSelect('item.tcRefId', 'tcRefId')
      .addSelect('execution.id', 'executionId')
      .addSelect('execution.executionIndex', 'executionIndex')
      .addSelect('execution.finishedAt', 'finishedAt')
      .addSelect('execution.branch', 'branch')
      .addSelect('run.id', 'testRunId')
      .addSelect('run.name', 'testRunName')
      .addSelect('run.testSuiteId', 'testSuiteId')
      .addSelect('item.errorLog', 'errorLog')
      .where('run.projectId = :projectId', { projectId })
      .andWhere('run.executionMode = :executionMode', { executionMode: 'automated' })
      .andWhere('execution.status IN (:...statuses)', { statuses: ['completed', 'failed'] })
      .andWhere('execution.finishedAt >= :fromDate', { fromDate })
      .andWhere('item.tcRefId IS NOT NULL');
  }

  private mapRow(row: RawDashboardRow): AutomationDashboardResultRow {
    return {
      status: row.status,
      testCaseId: Number(row.testCaseId),
      title: row.title,
      tcRefId: row.tcRefId,
      executionId: Number(row.executionId),
      executionIndex: Number(row.executionIndex),
      finishedAt: row.finishedAt instanceof Date ? row.finishedAt : new Date(row.finishedAt),
      branch: row.branch,
      testRunId: Number(row.testRunId),
      testRunName: row.testRunName,
      testSuiteId: row.testSuiteId ? Number(row.testSuiteId) : null,
      errorLog: row.errorLog,
    };
  }

  private async loadCatalogCoverage(projectId: number): Promise<AutomationDashboardCatalogCoverage> {
    const raw = await this.testCaseRepo
      .createQueryBuilder('tc')
      .select('tc.automationTestCoverage', 'coverage')
      .addSelect('COUNT(*)', 'count')
      .where('tc.projectId = :projectId', { projectId })
      .andWhere('tc.status != :deprecated', { deprecated: 'deprecated' })
      .groupBy('tc.automationTestCoverage')
      .getRawMany<{ coverage: string | null; count: string }>();

    const totals = { auto: 0, manual: 0, modified: 0 };
    for (const row of raw) {
      const key = String(row.coverage ?? 'manual').toLowerCase();
      const count = Number(row.count);
      if (key === 'auto') totals.auto = count;
      else if (key === 'manual') totals.manual = count;
      else if (key === 'modified') totals.modified = count;
    }

    const denominator = totals.manual + totals.modified;
    return {
      autoCount: totals.auto,
      manualCount: totals.manual,
      modifiedCount: totals.modified,
      coveragePercent: denominator > 0 ? Math.round((totals.auto / denominator) * 100) : 0,
    };
  }
}
