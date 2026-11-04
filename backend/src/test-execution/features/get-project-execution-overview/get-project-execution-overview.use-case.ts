import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { TEST_RUN_STATUSES, TestRunStatus } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { ProjectExecutionOverview } from '../../../test-management/public/project-execution-overview.registry';
import { TestRunExecution } from '../../../test-runs/test-run-execution.entity';
import { TestRunItem } from '../../../test-runs/test-run-item.entity';
import { TestRun } from '../../../test-runs/test-run.entity';

// Outline parents summarize their example children and are not separate results.
const LEAF_RESULT_SQL = `NOT EXISTS (
  SELECT 1 FROM test_run_items child
  WHERE child."parentOutlineId" = item.id
    AND child."testRunExecutionId" = item."testRunExecutionId"
)`;

@Injectable()
export class GetProjectExecutionOverviewUseCase {
  constructor(
    @InjectRepository(TestRun) private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem) private readonly runItemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunExecution) private readonly executionRepo: Repository<TestRunExecution>,
  ) {}

  async execute(input: { projectId: number }): Promise<ProjectExecutionOverview> {
    const { projectId } = input;
    const [runByStatusRaw, recentRunsRaw, finishedExecutionsRaw, teamWorkloadRaw] = await Promise.all([
      this.runRepo
        .createQueryBuilder('r')
        .select('r.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('r.projectId = :projectId', { projectId })
        .groupBy('r.status')
        .getRawMany(),

      this.runRepo
        .createQueryBuilder('r')
        .leftJoin('r.items', 'item', `item.testRunExecutionId = r.currentExecutionId AND ${LEAF_RESULT_SQL}`)
        .select('r.id', 'id')
        .addSelect('r.name', 'name')
        .addSelect('r.status', 'status')
        .addSelect('r.createdAt', 'createdAt')
        .addSelect('COUNT(item.id)', 'itemCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'passed' THEN 1 ELSE 0 END)`, 'passCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'failed' THEN 1 ELSE 0 END)`, 'failCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'skipped' THEN 1 ELSE 0 END)`, 'skipCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'error' THEN 1 ELSE 0 END)`, 'errorCount')
        .where('r.projectId = :projectId', { projectId })
        .groupBy('r.id')
        .orderBy('r.createdAt', 'DESC')
        .limit(5)
        .getRawMany(),

      // Select the latest five finished executions first; reverse for the chart later.
      // A parent outline is a rollup, so count its example outcomes only.
      this.executionRepo
        .createQueryBuilder('e')
        .innerJoin('e.testRun', 'r')
        .leftJoin('e.items', 'item', LEAF_RESULT_SQL)
        .select('r.id', 'id')
        .addSelect('e.id', 'executionId')
        .addSelect('r.name', 'name')
        .addSelect('e.createdAt', 'createdAt')
        .addSelect('e.finishedAt', 'finishedAt')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'passed' THEN 1 ELSE 0 END)`, 'passCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'failed' THEN 1 ELSE 0 END)`, 'failCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'error' THEN 1 ELSE 0 END)`, 'errorCount')
        .where('r.projectId = :projectId', { projectId })
        .andWhere('e.status IN (:...statuses)', { statuses: ['completed', 'failed'] })
        .andWhere('e.finishedAt IS NOT NULL')
        .groupBy('e.id')
        .addGroupBy('r.id')
        .orderBy('e.finishedAt', 'DESC')
        .addOrderBy('e.id', 'DESC')
        .limit(5)
        .getRawMany(),

      this.runItemRepo
        .createQueryBuilder('item')
        .innerJoin('item.testRun', 'run')
        .select('item.assignedTo', 'assignedTo')
        .addSelect('COUNT(item.id)', 'total')
        .addSelect(
          `SUM(CASE WHEN item.executionStatus NOT IN ('not_executed') THEN 1 ELSE 0 END)`,
          'done',
        )
        .where('run.projectId = :projectId', { projectId })
        .andWhere('run.status = :inProgress', { inProgress: 'in_progress' })
        .andWhere('item.testRunExecutionId = run.currentExecutionId')
        .andWhere('item.assignedTo IS NOT NULL')
        .groupBy('item.assignedTo')
        .getRawMany(),
    ]);

    const runByStatus = Object.fromEntries(TEST_RUN_STATUSES.map((status) => [status, 0])) as Record<TestRunStatus, number>;
    let runTotal = 0;
    runByStatusRaw.forEach((r) => {
      const count = Number(r.count);
      runByStatus[r.status as TestRunStatus] = count;
      runTotal += count;
    });
    const passRateTrend = finishedExecutionsRaw.map((r) => {
      const passCount = Number(r.passCount);
      const failCount = Number(r.failCount);
      const errorCount = Number(r.errorCount);
      const executedCount = passCount + failCount + errorCount;
      return {
        id: Number(r.id),
        executionId: Number(r.executionId),
        name: r.name,
        createdAt: r.createdAt,
        finishedAt: r.finishedAt,
        passCount,
        failCount,
        errorCount,
        executedCount,
        passRate: executedCount > 0 ? Number(((passCount / executedCount) * 100).toFixed(4)) : null,
      };
    }).reverse();

    return {
      testRuns: {
        total: runTotal,
        byStatus: runByStatus,
        recent: recentRunsRaw.map((r) => ({
          id: r.id,
          name: r.name,
          status: r.status,
          createdAt: r.createdAt,
          itemCount: Number(r.itemCount),
          passCount: Number(r.passCount),
          failCount: Number(r.failCount),
          skipCount: Number(r.skipCount),
          errorCount: Number(r.errorCount),
        })),
        passRateTrend,
      },
      teamWorkload: teamWorkloadRaw.map((w) => ({
        assignedTo: w.assignedTo,
        total: Number(w.total),
        done: Number(w.done),
      })),
    };
  }
}
