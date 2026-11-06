import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { AutomationFailureRate } from '@testsaurus/shared';
import { DataSource, In, Repository } from 'typeorm';
import { AuditLogService, type AuditActor } from '../audit-log/audit-log.service';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../test-management/public/catalog-review.facade';
import { TestRunExecution } from '../test-execution/domain/test-run-execution.entity';
import { TestRunItem } from '../test-execution/domain/test-run-item.entity';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { ProjectAutomationFailureRateSnapshot } from '../test-execution/domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource } from '../test-execution/domain/project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings } from '../test-execution/domain/project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from '../test-execution/domain/project-dashboard-automation-test-run.entity';

const LOOKBACK_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_CLEAN_RESULTS_PER_RUN = 30;

type Candidate = { execution: TestRunExecution; executedCount: number; failedCount: number; errorCount: number; failureRate: number };

@Injectable()
export class AutomationReportingService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ProjectDashboardAutomationTestRun) private readonly selectionRepo: Repository<ProjectDashboardAutomationTestRun>,
    @InjectRepository(ProjectAutomationFailureRateSnapshot) private readonly snapshotRepo: Repository<ProjectAutomationFailureRateSnapshot>,
    @InjectRepository(ProjectAutomationFailureRateSnapshotSource) private readonly sourceRepo: Repository<ProjectAutomationFailureRateSnapshotSource>,
    @InjectRepository(ProjectAutomationReportingSettings) private readonly settingsRepo: Repository<ProjectAutomationReportingSettings>,
    @InjectRepository(TestRun) private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution) private readonly executionRepo: Repository<TestRunExecution>,
    @InjectRepository(TestRunItem) private readonly itemRepo: Repository<TestRunItem>,
    private readonly auditLog: AuditLogService,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
  ) {}

  async selections(projectId: number) {
    const selections = await this.selectionRepo.find({ where: { projectId }, relations: ['testRun'], order: { createdAt: 'ASC' } });
    return selections.filter((selection) => selection.testRun?.executionMode === 'automated').map(({ testRun }) => ({
      id: testRun.id, name: testRun.name, branch: testRun.branch, status: testRun.status,
    }));
  }

  async replaceSelections(projectId: number, testRunIds: number[], actor: AuditActor) {
    if (new Set(testRunIds).size !== testRunIds.length) {
      throw new BadRequestException('testRunIds must not contain duplicates');
    }
    if (testRunIds.length > 50) throw new BadRequestException('At most 50 test runs can be measured');

    return this.mutateSelections(projectId, () => testRunIds, actor);
  }

  async updateSelections(projectId: number, addTestRunIds: number[], removeTestRunIds: number[], actor: AuditActor) {
    if (addTestRunIds.some((id) => removeTestRunIds.includes(id))) {
      throw new BadRequestException('A test run cannot be both added and removed');
    }
    return this.mutateSelections(projectId, (before) => [
      ...before.filter((id) => !removeTestRunIds.includes(id)),
      ...addTestRunIds.filter((id) => !before.includes(id)),
    ], actor, [...addTestRunIds, ...removeTestRunIds]);
  }

  private async mutateSelections(
    projectId: number,
    select: (before: number[]) => number[],
    actor: AuditActor,
    touchedIds: number[] = [],
  ) {
    const selected = await this.dataSource.transaction(async (manager) => {
      // Serialize every selection write for a project, including the first write
      // (when there is no settings row yet), and the legacy replacement API.
      const project = await this.catalog.lockProject(projectId, this.scopes.current()!);
      if (!project) throw new NotFoundException('Project not found');
      const repo = manager.getRepository(ProjectDashboardAutomationTestRun);
      const before = (await repo.find({ where: { projectId } })).map((row) => row.testRunId).sort((a, b) => a - b);
      const after = select(before).sort((a, b) => a - b);
      if (after.length > 50) throw new BadRequestException('At most 50 test runs can be measured');
      const validateIds = [...new Set([...after, ...touchedIds])];
      const runs = validateIds.length ? await manager.getRepository(TestRun).find({ where: { id: In(validateIds) } }) : [];
      if (runs.length !== validateIds.length || runs.some((run) => run.projectId !== projectId || run.executionMode !== 'automated')) {
        throw new BadRequestException('Every measured test run must be an automated test run in this project');
      }
      if (before.length === after.length && before.every((id, index) => id === after[index])) return null;
      const removed = before.filter((id) => !after.includes(id));
      const added = after.filter((id) => !before.includes(id));
      if (removed.length) await repo.delete({ projectId, testRunId: In(removed) });
      if (added.length) await repo.save(added.map((testRunId) => repo.create({ projectId, testRunId })));
      await manager.getRepository(ProjectAutomationReportingSettings).upsert(
        { projectId, updatedAt: new Date() },
        ['projectId'],
      );
      return { before, after };
    });
    if (selected) await this.auditLog.log('ProjectAutomationReporting' as any, projectId, projectId, 'updated', actor, { selectedTestRunIds: { old: selected.before, new: selected.after } });
    return this.selections(projectId);
  }

  async quality(projectId: number): Promise<AutomationFailureRate> {
    const selections = await this.selectionRepo.find({ where: { projectId }, order: { createdAt: 'DESC' } });
    if (!selections.length) return this.empty('not_configured', 0, 'Select automated test runs in Test Runs Measurement settings.');
    const latest = await this.snapshotRepo.findOne({ where: { projectId }, order: { calculatedAt: 'DESC', id: 'DESC' } });
    if (!latest) return this.empty('awaiting_refresh', selections.length, 'The first report will be calculated during the next daily refresh.');
    const settings = await this.settingsRepo.findOne({ where: { projectId } });
    const changedAfterSnapshot = !!settings && settings.updatedAt > latest.calculatedAt;
    const overdue = Date.now() - latest.calculatedAt.getTime() > 26 * 60 * 60 * 1000;
    const availability = changedAfterSnapshot || overdue ? 'stale' : latest.contributingRunCount ? 'ready' : 'no_eligible_results';
    return {
      availability,
      snapshotId: latest.id,
      selectedRunCount: selections.length,
      contributingRunCount: latest.contributingRunCount,
      executedCount: latest.executedCount,
      failedCount: latest.failedCount,
      errorCount: latest.errorCount,
      failureRate: latest.failureRate === null ? null : Number(latest.failureRate),
      calculatedAt: latest.calculatedAt.toISOString(),
      ...(availability === 'stale' ? { message: 'Showing the latest completed calculation; a refresh is pending or failed.' } : {}),
    };
  }

  async calculateAll(): Promise<{ projectCount: number; snapshotCount: number }> {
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

  private empty(availability: 'not_configured' | 'awaiting_refresh', selectedRunCount: number, message: string): AutomationFailureRate {
    return { availability, snapshotId: null, selectedRunCount, contributingRunCount: 0, executedCount: 0, failedCount: 0, errorCount: 0, failureRate: null, calculatedAt: null, message };
  }
}
