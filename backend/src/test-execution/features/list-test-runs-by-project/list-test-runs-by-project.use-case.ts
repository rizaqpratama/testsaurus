import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TestRunExecutionSummary } from '@testsaurus/shared';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { QueryTestRunDto } from './query-test-run.dto';
import { TestRun } from '../../domain/test-run.entity';
import { TestRunReader } from '../../domain/test-run-reader';

@Injectable()
export class ListTestRunsByProjectUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    private readonly catalog: ExecutionCatalogFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly reader: TestRunReader,
  ) {}

  async execute(input: { projectId: number; query?: QueryTestRunDto }): Promise<{ data: TestRun[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const { projectId, query } = input;
    return this.reader.readCatalogSnapshot(() => this.findByProjectFromSnapshot(projectId, query));
  }

  private async findByProjectFromSnapshot(projectId: number, query?: QueryTestRunDto): Promise<{ data: TestRun[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const measuredOnly = query?.membership === 'measured';
    const page = measuredOnly ? 1 : (query?.page ?? 1);
    const limit = measuredOnly ? 50 : (query?.limit ?? 20);
    const skip = (page - 1) * limit;

    const qb = this.runRepo
      .createQueryBuilder('run')
      .leftJoinAndSelect('run.executions', 'currentExecution', 'currentExecution.id = run.currentExecutionId')
      .andWhere('run.projectId = :projectId', { projectId });

    if (query?.q) {
      qb.andWhere('run.name ILIKE :q', { q: `%${query.q}%` });
    }
    if (query?.testSuiteId) {
      qb.andWhere('run.testSuiteId = :testSuiteId', { testSuiteId: query.testSuiteId });
    }
    if (query?.status) {
      qb.andWhere('run.status = :status', { status: query.status });
    }
    if (query?.executionMode) {
      qb.andWhere('run.executionMode = :executionMode', { executionMode: query.executionMode });
    }
    if (query?.branch) {
      qb.andWhere('run.branch ILIKE :branch', { branch: `%${query.branch}%` });
    }
    if (query?.from) {
      const fromDate = new Date(query.from);
      if (!isNaN(fromDate.getTime())) {
        qb.andWhere('run.createdAt >= :fromDate', { fromDate });
      }
    }
    if (query?.to) {
      const toDate = new Date(query.to);
      if (!isNaN(toDate.getTime())) {
        qb.andWhere('run.createdAt <= :toDate', { toDate });
      }
    }
    if (query?.membership === 'measured' || query?.membership === 'other') {
      const membership = query.membership === 'measured' ? 'EXISTS' : 'NOT EXISTS';
      qb.andWhere(`${membership} (
        SELECT 1 FROM project_dashboard_automation_test_runs measured
        WHERE measured."testRunId" = run.id AND measured."projectId" = run."projectId"
      )`);
    }

    qb.orderBy('run.createdAt', 'DESC').addOrderBy('run.id', 'DESC').skip(skip).take(limit);
    const [data, total] = await qb.getManyAndCount();
    const workflows = await this.catalog.workflowDefinitions([...new Set(data.map(run => run.testSuiteWorkflowId).filter((id): id is number => id != null))], this.transactions.current());
    const workflowsById = new Map(workflows.map(workflow => [workflow.id, workflow]));
    for (const run of data) {
      Object.assign(run, { testSuiteWorkflow: run.testSuiteWorkflowId == null ? null : workflowsById.get(run.testSuiteWorkflowId) ?? null });
      const current = run.executions?.[0] ?? run.currentExecution ?? null;
      run.currentExecution = current;
      run.items = [];
    }

    const executionIds = data
      .map((run) => run.currentExecutionId ?? run.currentExecution?.id)
      .filter((id): id is number => typeof id === 'number' && Number.isFinite(id));

    if (executionIds.length > 0) {
      const items = await this.itemRepo.find({
        where: { testRunExecutionId: In(executionIds) },
        select: ['id', 'testRunExecutionId', 'executionStatus', 'parentOutlineId', 'tcRefId'],
      });
      const summaryByExecution = new Map<number, TestRunExecutionSummary>();
      for (const id of executionIds) {
        summaryByExecution.set(id, { total: 0, executed: 0, byExecutionStatus: {} });
      }
      for (const item of items) {
        if (!item.testRunExecutionId) continue;
        const isOutlineParent = item.parentOutlineId == null && item.tcRefId == null;
        if (isOutlineParent) continue;
        const summary = summaryByExecution.get(item.testRunExecutionId);
        if (!summary) continue;
        summary.total += 1;
        summary.byExecutionStatus[item.executionStatus] =
          (summary.byExecutionStatus[item.executionStatus] ?? 0) + 1;
      }
      for (const summary of summaryByExecution.values()) {
        summary.executed = summary.total - (summary.byExecutionStatus.not_executed ?? 0);
      }
      for (const run of data) {
        const currentId = run.currentExecutionId ?? run.currentExecution?.id;
        if (currentId) {
          const summary = summaryByExecution.get(currentId);
          if (summary) {
            if (run.currentExecution) {
              run.currentExecution.summary = summary;
            }
            run.summary = summary;
          }
        }
      }
    }

    const runsWithoutExecution = data.filter((run) => !run.currentExecutionId);
    if (runsWithoutExecution.length > 0) {
      const runIds = runsWithoutExecution.map((run) => run.id);
      const items = await this.itemRepo.find({
        where: { testRunId: In(runIds) },
        select: ['id', 'testRunId', 'executionStatus', 'parentOutlineId', 'tcRefId'],
      });
      const summaryByRun = new Map<number, TestRunExecutionSummary>();
      for (const id of runIds) {
        summaryByRun.set(id, { total: 0, executed: 0, byExecutionStatus: {} });
      }
      for (const item of items) {
        const isOutlineParent = item.parentOutlineId == null && item.tcRefId == null;
        if (isOutlineParent) continue;
        const summary = summaryByRun.get(item.testRunId);
        if (!summary) continue;
        summary.total += 1;
        summary.byExecutionStatus[item.executionStatus] =
          (summary.byExecutionStatus[item.executionStatus] ?? 0) + 1;
      }
      for (const summary of summaryByRun.values()) {
        summary.executed = summary.total - (summary.byExecutionStatus.not_executed ?? 0);
      }
      for (const run of runsWithoutExecution) {
        const summary = summaryByRun.get(run.id);
        if (summary) {
          run.summary = summary;
        }
      }
    }

    return { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }
}
