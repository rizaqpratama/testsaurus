import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { TestRunExecutionTrigger } from '@testsaurus/shared';
import { DataSource, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../identity/public/identity-audit.facade';
import { AuditActor } from '../../identity/public/audit-record';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { ExecutionCatalogFacade } from '../../test-management/public/execution-catalog.facade';
import { TestRunAutomationConfig } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunItem } from './test-run-item.entity';
import { normalizeSourceRefId } from './test-run-reference';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRun } from './test-run.entity';
import { GithubDispatchContext, getSnapshotBackground } from './test-run-support';
import { TestRunReader } from './test-run-reader';
import { ExecutionPlanning } from './execution-planning';
import { GithubBuilds } from './github-builds';

@Injectable()
export class ExecutionStarter {
  constructor(
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly catalog: ExecutionCatalogFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly dataSource: DataSource,
    private readonly reader: TestRunReader,
    private readonly planning: ExecutionPlanning,
    private readonly githubBuilds: GithubBuilds,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  /**
   * Closes over the current execution and starts a fresh one: claims the next
   * executionIndex under a pessimistic run lock, copies membership from the
   * current execution with content refreshed from the live test cases, resets
   * results, and flips run.currentExecutionId. Previous executions stay intact
   * (and editable/re-runnable).
   */
  async startNewExecution(
    runId: number,
    actor: AuditActor = { id: null, sub: null },
    opts?: { trigger?: TestRunExecutionTrigger; automationContext?: GithubDispatchContext },
  ): Promise<TestRun> {
    const trigger = opts?.trigger ?? 'manual';
    const execId = await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, {
        where: { id: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      if (run.executionMode === 'automated') {
        await this.githubBuilds.assertGithubBuildSlotAvailable(em, runId);
      }

      const raw = await em
        .createQueryBuilder(TestRunExecution, 'execution')
        .select('MAX(execution.executionIndex)', 'max')
        .where('execution.testRunId = :runId', { runId })
        .getRawOne<{ max: string | null }>();
      const nextIndex = (Number(raw?.max) || 0) + 1;

      let caseIds: number[];
      let automationSnapshot: {
        branch: string | null;
        commit: string | null;
        configurationVersion: number | null;
        testSuiteWorkflowId: number | null;
        workflowName: string | null;
        githubRepoOwner: string | null;
        githubRepoName: string | null;
        githubWorkflowFile: string | null;
      } | null = null;
      let outlineSelections: Map<number, Set<number>> | undefined;

      if (run.executionMode === 'automated') {
        const captured = opts?.automationContext;
        if (captured) {
          caseIds = captured.testCaseIds;
          outlineSelections = new Map(
            captured.outlineSelections.map((selection) => [selection.testCaseId, new Set(selection.rowIndexes)]),
          );
          automationSnapshot = {
            branch: captured.branch,
            commit: captured.commit,
            configurationVersion: captured.configurationVersion,
            testSuiteWorkflowId: captured.workflowId,
            workflowName: captured.workflowName,
            githubRepoOwner: captured.repoOwner,
            githubRepoName: captured.repoName,
            githubWorkflowFile: captured.workflowPath,
          };
        } else {
          const config = await em.findOne(TestRunAutomationConfig, { where: { testRunId: runId } });
          if (!config) throw new BadRequestException('Automation configuration is missing for this test run');
          const workflow = config.testSuiteWorkflowId
            ? await this.catalog.workflow(config.testSuiteWorkflowId, undefined, this.transactions.current())
            : null;
          const project = await this.catalog.projectDispatchConfiguration(run.projectId, this.transactions.current());
          const configured = await em.find(TestRunConfiguredTestCase, { where: { testRunId: runId } });
          caseIds = configured.map((item) => item.testCaseId);
          outlineSelections = new Map(
            (config.outlineSelections ?? []).map((selection) => [selection.testCaseId, new Set(selection.rowIndexes)]),
          );
          automationSnapshot = {
            branch: config.branch,
            commit: config.commit,
            configurationVersion: config.version,
            testSuiteWorkflowId: config.testSuiteWorkflowId,
            workflowName: workflow?.name ?? null,
            githubRepoOwner: project?.githubRepoOwner?.trim() || null,
            githubRepoName: workflow?.githubRepoName?.trim() || null,
            githubWorkflowFile: workflow ? this.githubBuilds.normalizeWorkflowPath(workflow.workflowFile) : null,
          };
        }
      } else {
        const sourceItems = run.currentExecutionId
          ? await em.find(TestRunItem, { where: { testRunExecutionId: run.currentExecutionId } })
          : await em.find(TestRunItem, { where: { testRunId: runId } });
        // Items whose source was purged have no case left to snapshot; trashed
        // sources drop out below, so a new execution reflects the live suite.
        caseIds = [...new Set(sourceItems.map((item) => item.testCaseId).filter((id): id is number => id != null))];
      }

      if (!caseIds.length) throw new BadRequestException('At least one test case must be configured');

      const testCasesToValidate = caseIds.length
        ? await this.catalog.runnableDefinitions(caseIds, this.transactions.current())
        : [];
      const availableIds = new Set(testCasesToValidate.map((testCase) => testCase.id));
      const unavailableIds = caseIds.filter((id) => !availableIds.has(id));
      if (run.executionMode === 'automated' && unavailableIds.length) {
        // The scope was captured before these cases moved to Trash. Dispatching
        // the remainder would silently shrink the suite, so stop and let the
        // user review the run settings.
        throw new ConflictException({
          code: 'TEST_CASES_UNAVAILABLE',
          message: `Test cases were deleted while this build was being prepared: ${unavailableIds.join(', ')}. Review the run settings and try again.`,
          testCaseIds: unavailableIds,
        });
      }
      if (!testCasesToValidate.length) {
        throw new BadRequestException(
          'None of this run\'s test cases are available any more (deleted or in Trash). Restore them or add test cases before starting a new execution.',
        );
      }
      this.planning.assertTestCasesRunnable(testCasesToValidate);

      const execution = await em.save(
        em.create(TestRunExecution, {
          testRunId: runId,
          executionIndex: nextIndex,
          status: run.executionMode === 'automated' ? 'created' : 'not_started',
          trigger,
          branch: automationSnapshot?.branch ?? run.branch ?? null,
          commit: automationSnapshot?.commit ?? run.commit ?? null,
          configurationVersion: automationSnapshot?.configurationVersion ?? null,
          testSuiteWorkflowId: automationSnapshot?.testSuiteWorkflowId ?? null,
          workflowName: automationSnapshot?.workflowName ?? null,
          githubRepoOwner: automationSnapshot?.githubRepoOwner ?? null,
          githubRepoName: automationSnapshot?.githubRepoName ?? null,
          githubWorkflowFile: automationSnapshot?.githubWorkflowFile ?? null,
          createdByUserId: actor.id ?? null,
        }),
      );
      const testCases = caseIds.length
        ? await this.catalog.snapshots(caseIds, this.transactions.current())
        : [];

      const snapshots = testCases.map((tc) =>
        em.create(TestRunSnapshot, {
          testRunId: runId,
          testRunExecutionId: execution.id,
          testCaseId: tc.id,
          snapshotRefId: normalizeSourceRefId(tc.refId),
          snapshotTitle: tc.title,
          snapshotSteps: { rawContent: tc.content ?? '' },
          snapshotBackground: getSnapshotBackground(tc),
          snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
          snapshotFolderId: tc.folderId ?? null,
        }),
      );
      const savedSnapshots = snapshots.length ? await em.save(snapshots) : [];
      const snapshotByCaseId = new Map<number, TestRunSnapshot>(
        savedSnapshots
          .filter((snapshot) => snapshot.testCaseId != null)
          .map((snapshot) => [snapshot.testCaseId as number, snapshot]),
      );

      await this.planning.saveExpandedItems(
        testCases,
        snapshotByCaseId,
        (data) => em.create(TestRunItem, data as Partial<TestRunItem>),
        (data) => em.save(data),
        (data) => em.save(data),
        runId,
        execution.id,
        outlineSelections,
      );

      await em.update(TestRun, runId, {
        currentExecutionId: execution.id,
        status: execution.status,
        startedAt: null,
        finishedAt: null,
        callbackReceivedAt: null,
        githubRunId: null,
        githubWorkflowUrl: null,
        githubCheckRunId: null,
        githubActorUserId: null,
      });
      return execution.id;
    });

    const result = await this.reader.findOne(runId);
    this.auditLog?.log('TestRun', runId, result.projectId, 'updated', actor, {
      action: 'execution_started',
      executionId: execId,
      executionIndex: result.currentExecution?.executionIndex ?? null,
      trigger,
    });
    return result;
  }

  /**
   * The index startNewExecution is about to claim. Read before the dispatch so
   * the workflow can be labelled with the execution it will report into; a lost
   * race only mislabels the GitHub run, it never affects stored data.
   */
  private async peekNextExecutionIndex(runId: number): Promise<number> {
    const raw = await this.executionRepo
      .createQueryBuilder('execution')
      .select('MAX(execution.executionIndex)', 'max')
      .where('execution.testRunId = :runId', { runId })
      .getRawOne<{ max: string | null }>();
    return (Number(raw?.max) || 0) + 1;
  }
}
