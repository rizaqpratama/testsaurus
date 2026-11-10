import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ProjectAutomationFailureRateSnapshot } from '../../domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource } from '../../domain/project-automation-failure-rate-source.entity';
import { ProjectDashboardAutomationTestRun } from '../../domain/project-dashboard-automation-test-run.entity';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { TestRun } from '../../domain/test-run.entity';

const LOOKBACK_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_CLEAN_RESULTS_PER_RUN = 30;

type Candidate = { execution: TestRunExecution; executedCount: number; failedCount: number; errorCount: number; failureRate: number };

/** Daily refresh: saves a failure-rate snapshot for every project that measures automated runs. */
@Injectable()
export class CalculateAutomationFailureRatesUseCase {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ProjectDashboardAutomationTestRun) private readonly selectionRepo: Repository<ProjectDashboardAutomationTestRun>,
    @InjectRepository(ProjectAutomationFailureRateSnapshot) private readonly snapshotRepo: Repository<ProjectAutomationFailureRateSnapshot>,
    @InjectRepository(ProjectAutomationFailureRateSnapshotSource) private readonly sourceRepo: Repository<ProjectAutomationFailureRateSnapshotSource>,
    @InjectRepository(TestRun) private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution) private readonly executionRepo: Repository<TestRunExecution>,
    @InjectRepository(TestRunItem) private readonly itemRepo: Repository<TestRunItem>,
  ) {}

  async execute(_input: Record<string, never> = {}): Promise<{ projectCount: number; snapshotCount: number }> {
    const rows = await this.selectionRepo.createQueryBuilder('selection').select('DISTINCT selection.projectId', 'projectId').getRawMany<{ projectId: number }>();
    let snapshotCount = 0;
    for (const row of rows) { await this.calculateProject(Number(row.projectId)); snapshotCount++; }
    await this.snapshotRepo.createQueryBuilder().delete().where('calculatedAt < :cutoff', { cutoff: new Date(Date.now() - 396 * 24 * 60 * 60 * 1000) }).execute();
    return { projectCount: rows.length, snapshotCount };
  }

  async calculateProject(projectId: number): Promise<void> {
    const runs = await this.runRepo.createQueryBuilder('run')
      .innerJoin(ProjectDashboardAutomationTestRun, 'selection', 'selection.testRunId = run.id AND selection.projectId = :projectId', { projectId })
      .where('run.executionMode = :mode', { mode: 'automated' }).getMany();
    const excluded = new Set<number>((await this.dataSource.query(
      `SELECT "executionId" FROM (SELECT DISTINCT ON ("executionId") "executionId", excluded
       FROM automation_build_exclusions WHERE "projectId" = $1 ORDER BY "executionId", id DESC) latest WHERE excluded`, [projectId],
    )).map((row: { executionId: number }) => row.executionId));
    const sources: Array<{ run: TestRun; candidate: Candidate }> = [];
    for (const run of runs) {
      const candidates = await this.candidatesForRun(run.id);
      for (const candidate of this.removeOutliers(candidates.filter((candidate) => !excluded.has(candidate.execution.id))).slice(0, MAX_CLEAN_RESULTS_PER_RUN)) sources.push({ run, candidate });
    }
    const executedCount = sources.reduce((sum, source) => sum + source.candidate.executedCount, 0);
    const failedCount = sources.reduce((sum, source) => sum + source.candidate.failedCount, 0);
    const errorCount = sources.reduce((sum, source) => sum + source.candidate.errorCount, 0);
    const snapshot = await this.snapshotRepo.save(this.snapshotRepo.create({
      projectId, selectedRunCount: runs.length, contributingRunCount: new Set(sources.map((source) => source.run.id)).size,
      executedCount, failedCount, errorCount,
      failureRate: executedCount ? (((failedCount + errorCount) / executedCount) * 100).toFixed(4) : null,
    }));
    if (sources.length) await this.sourceRepo.save(sources.map(({ run, candidate }) => this.sourceRepo.create({
      snapshotId: snapshot.id, testRunId: run.id, testRunName: run.name, executionId: candidate.execution.id,
      executionIndex: candidate.execution.executionIndex, finishedAt: candidate.execution.finishedAt!,
      executedCount: candidate.executedCount, failedCount: candidate.failedCount, errorCount: candidate.errorCount,
      failureRate: candidate.failureRate.toFixed(4),
    })));
  }

  private async candidatesForRun(testRunId: number): Promise<Candidate[]> {
    // Overall outcome does not determine whether recorded item results qualify.
    const executions = await this.executionRepo.find({ where: { testRunId }, order: { finishedAt: 'DESC', executionIndex: 'DESC' } });
    const cutoff = Date.now() - LOOKBACK_MS;
    const candidates: Candidate[] = [];
    for (const execution of executions) {
      if (!execution.finishedAt || execution.finishedAt.getTime() < cutoff) continue;
      const raw = await this.itemRepo.createQueryBuilder('item').select(`COUNT(*) FILTER (WHERE item.executionStatus IN ('passed', 'failed', 'error'))`, 'executed')
        .addSelect(`COUNT(*) FILTER (WHERE item.executionStatus = 'failed')`, 'failed').addSelect(`COUNT(*) FILTER (WHERE item.executionStatus = 'error')`, 'error')
        .where('item.testRunExecutionId = :executionId', { executionId: execution.id }).getRawOne<{ executed: string; failed: string; error: string }>();
      const executedCount = Number(raw?.executed ?? 0); if (!executedCount) continue;
      const failedCount = Number(raw?.failed ?? 0), errorCount = Number(raw?.error ?? 0);
      candidates.push({ execution, executedCount, failedCount, errorCount, failureRate: ((failedCount + errorCount) / executedCount) * 100 });
    }
    return candidates;
  }

  private removeOutliers(candidates: Candidate[]): Candidate[] {
    if (candidates.length < 4) return candidates;
    const rates = candidates.map((candidate) => candidate.failureRate).sort((a, b) => a - b);
    const median = (values: number[]) => { const mid = Math.floor(values.length / 2); return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2; };
    const lower = rates.slice(0, Math.floor(rates.length / 2));
    const upper = rates.slice(Math.ceil(rates.length / 2));
    const q1 = median(lower), q3 = median(upper), iqr = q3 - q1;
    return candidates.filter((candidate) => candidate.failureRate >= q1 - 1.5 * iqr && candidate.failureRate <= q3 + 1.5 * iqr);
  }
}
