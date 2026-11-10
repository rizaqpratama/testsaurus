import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ExecutionPlanSummary,
  JOB_PLAN_TESTSAURUS_REFS_KEY,
  JobPlanDocument,
  buildExecutionPlanSummary,
  resolveJobPlanBranch,
} from '@testsaurus/shared';
import { DataSource, In, Repository } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { ExecutionCatalogFacade } from '../../test-management/public/execution-catalog.facade';
import { extractRawContent } from '../../test-management/public/gherkin';
import { parseJobPlanDispatchYaml, parseJobPlanYaml } from '../../test-management/public/job-plan-format';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRun } from './test-run.entity';
import { TestRunExecutionSummary } from './test-run-support';

@Injectable()
export class TestRunReader {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunIngest)
    private readonly ingestRepo: Repository<TestRunIngest>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly catalog: ExecutionCatalogFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly dataSource: DataSource,
  ) {}

  async findOne(
    id: number,
    executionId?: number,
    options?: { includeItems?: boolean },
  ): Promise<TestRun> {
    return this.readCatalogSnapshot(() => this.findOneFromSnapshot(id, executionId, options));
  }

  private async findOneFromSnapshot(
    id: number,
    executionId?: number,
    options?: { includeItems?: boolean },
  ): Promise<TestRun> {
    const includeItems = options?.includeItems !== false;
    const run = await this.runRepo.findOne({
      where: { id },
    });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);

    Object.assign(run, { testSuiteWorkflow: run.testSuiteWorkflowId == null ? null
      : await this.catalog.workflow(run.testSuiteWorkflowId, undefined, this.transactions.current()) });
    if (run.currentExecutionId) {
      const execution = await this.getExecutionOrCurrent(run, executionId);
      run.items = includeItems ? await this.loadExecutionItems(execution.id) : [];
      await this.attachIngestDiagnostics([execution]);
      await this.attachIngestHistory([execution]);
      run.currentExecution = execution;
    } else {
      // Legacy/robustness path: run without executions (should not happen post-migration).
      run.items = includeItems
        ? await this.withLiveCatalogItems(() => this.itemRepo.find({
            where: { testRunId: id },
            relations: ['artifacts'],
            order: { id: 'ASC' },
          }), 2)
        : [];
      run.currentExecution = null;
    }
    return run;
  }

  private async getExecutionOrCurrent(run: TestRun, executionId?: number): Promise<TestRunExecution> {
    const targetId = executionId ?? run.currentExecutionId;
    if (!targetId) {
      throw new NotFoundException(`Test run #${run.id} has no executions`);
    }
    const execution = await this.executionRepo.findOne({
      where: { id: targetId, testRunId: run.id },
    });
    if (!execution) {
      throw new NotFoundException(`Execution #${targetId} not found for test run #${run.id}`);
    }
    await this.attachExecutionPlan(execution, run.projectId);
    return execution;
  }

  async loadExecutionItems(executionId: number): Promise<TestRunItem[]> {
    const items = await this.withLiveCatalogItems(() => this.itemRepo.find({
      where: { testRunExecutionId: executionId },
      relations: ['artifacts'],
      order: { id: 'ASC' },
    }), 2);
    const execution = await this.executionRepo.findOne({ where: { id: executionId }, select: ['id', 'acceptedIngestId'] });
    const acceptedIngestId = execution?.acceptedIngestId ?? null;
    for (const item of items) {
      item.artifacts = (item.artifacts ?? []).filter((artifact) =>
        acceptedIngestId == null
          ? artifact.testRunIngestId == null
          : artifact.testRunIngestId === acceptedIngestId || artifact.testRunIngestId == null,
      );
    }
    return items;
  }

  async attachExecutionPlan(execution: TestRunExecution, projectId: number): Promise<void> {
    execution.executionPlan = await this.enrichExecutionPlan(execution, projectId);
  }

  private buildExecutionPlanFromSnapshot(
    yaml: string | null,
    key: string | null,
    branch: string | null,
    storedDocument?: JobPlanDocument | null,
    tagNameById?: Record<number, string>,
  ): ExecutionPlanSummary | null {
    if (!yaml?.trim() || !key?.trim() || !branch?.trim()) return null;
    try {
      const parsedYaml = this.isDispatchJobPlanYaml(yaml) ? parseJobPlanDispatchYaml(yaml, key) : parseJobPlanYaml(yaml, key);
      const document = storedDocument ?? parsedYaml;
      const compiledRefsByJobName: Record<string, string> = {};
      const branchEntry = resolveJobPlanBranch(parsedYaml, branch);
      if (branchEntry) {
        for (const job of branchEntry.jobs) {
          const refs = job.env.find((entry) => entry.key === JOB_PLAN_TESTSAURUS_REFS_KEY)?.value ?? null;
          if (refs != null) compiledRefsByJobName[job.name.trim()] = refs;
        }
      }
      return buildExecutionPlanSummary({
        document,
        planKey: key,
        branch,
        phased: this.isDispatchJobPlanYaml(yaml),
        tagNameById,
        compiledRefsByJobName,
      });
    } catch {
      return null;
    }
  }

  private async enrichExecutionPlan(
    execution: TestRunExecution,
    projectId: number,
  ): Promise<ExecutionPlanSummary | null> {
    if (!execution.jobPlanYaml?.trim() || !execution.jobPlanKey?.trim() || !execution.branch?.trim()) {
      return null;
    }

    const tags = await this.catalog.tagsForExecutionPlan(projectId);
    const tagNameById = Object.fromEntries(tags.map((tag) => [tag.id, tag.name]));
    return this.buildExecutionPlanFromSnapshot(
      execution.jobPlanYaml,
      execution.jobPlanKey,
      execution.branch,
      undefined,
      tagNameById,
    );
  }

  private isDispatchJobPlanYaml(yaml: string): boolean {
    return /NV_QA_TESTSAURUS_PLAN:\s*["']?1["']?/.test(yaml);
  }

  async attachIngestDiagnostics(executions: TestRunExecution[]): Promise<void> {
    const legacyExecutions = executions.filter((execution) => execution.ingestDiagnostics == null);
    if (!legacyExecutions.length) return;
    const ingests = await this.ingestRepo.find({
      where: { testRunExecutionId: In(legacyExecutions.map((execution) => execution.id)) },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    for (const execution of executions) {
      // Modern outcomes persist their diagnostics with execution.status. Do not
      // replace them with an older ingest while attachment persistence is pending.
      if (execution.ingestDiagnostics != null) continue;
      const latest = (ingests ?? []).find((ingest) => ingest.testRunExecutionId === execution.id);
      execution.ingestDiagnostics = latest?.diagnostics ?? (latest?.driftedRefs?.length
        ? { driftedRefs: latest.driftedRefs, unattributedResults: [] } : null);
    }
  }

  async attachIngestHistory(executions: TestRunExecution[]): Promise<void> {
    const ids = executions.map((execution) => execution.id);
    if (!ids.length) return;
    const ingests = (await this.ingestRepo.find({
      where: { testRunExecutionId: In(ids) },
      order: { githubRunAttempt: 'ASC', createdAt: 'ASC', id: 'ASC' },
    })) ?? [];
    for (const execution of executions) {
      execution.ingestHistory = ingests
        .filter((ingest) => ingest.testRunExecutionId === execution.id)
        .map((ingest) => ({
          id: ingest.id,
          githubRunAttempt: ingest.githubRunAttempt,
          sourceDigest: ingest.sourceDigest,
          githubRunId: ingest.githubRunId,
          createdAt: ingest.createdAt,
        }));
      execution.hasAllureSource = ingests.some(
        (ingest) => ingest.testRunExecutionId === execution.id && !!ingest.rawArtifactKey,
      );
    }
  }

  computeExecutionSummary(items: TestRunItem[]): TestRunExecutionSummary {
    const byExecutionStatus: Record<string, number> = {};
    let total = 0;
    for (const item of items) {
      const isOutlineParent = item.parentOutlineId == null && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
      if (isOutlineParent) continue;
      total += 1;
      byExecutionStatus[item.executionStatus] = (byExecutionStatus[item.executionStatus] ?? 0) + 1;
    }
    const executed = total - (byExecutionStatus.not_executed ?? 0);
    return { total, executed, byExecutionStatus };
  }

  /** Owner projections share the original row read's MVCC snapshot. */
  async readCatalogSnapshot<T>(read: () => Promise<T>): Promise<T> {
    const scope = this.transactions.current();
    if (scope) return this.transactions.within(scope, read);
    return this.dataSource.transaction('REPEATABLE READ', () => {
      const scope = this.transactions.current();
      if (!scope) throw new Error('Catalog projection read requires an active transaction scope');
      return this.transactions.within(scope, read);
    });
  }

  async withLiveCatalogItems<T extends TestRunItem | TestRunItem[] | null>(load: () => Promise<T>, parentDepth: 0 | 2): Promise<T> {
    return this.readCatalogSnapshot(async () => {
      const result = await load();
      const items = Array.isArray(result) ? result : result ? [result] : [];
      if (!items.length) return result;
      const rows = await this.catalog.liveDefinitions([...new Set(items.map(item => item.testCaseId))], parentDepth, this.transactions.current());
      const byId = new Map(rows.map(row => [row.id, row]));
      for (const item of items) Object.assign(item, { testCase: byId.get(item.testCaseId) ?? null });
      return result;
    });
  }

  /**
   * Resolves the execution a call targets: the given one (validated to belong
   * to the run) or the run's current execution.
   */
}
