import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DEFAULT_GITHUB_BRANCH,
  TestRunAutomationConfiguration,
  TestRunExecutionTrigger,
  isActiveGithubBuildStatus,
  type ExecutionLayout,
} from '@testsaurus/shared';
import { createHash } from 'crypto';
import {
  DataSource,
  FindOptionsWhere,
  In,
  Repository,
} from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { AuditActor, AuditLogService, computeDiff } from '../audit-log/audit-log.service';
import { GithubService } from '../github/github.service';
import { IdentityFacade } from '../identity/public/identity.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../platform/public/database-transaction-scopes';
import { StorageService } from '../storage/storage.service';
import { QA_REPORTS_STORAGE } from '../storage/storage.tokens';
import { ExecutionCatalogFacade } from '../test-management/public/execution-catalog.facade';
import { expandScenarioOutline, extractRawContent, parseStepsWithTables } from '../test-management/public/gherkin';
import { TestRunReportLifecycle } from '../test-execution/domain/test-run-report-lifecycle';
import { CreateTestRunDto } from './dto/create-test-run.dto';
import { IngestTestRunResultsDto } from './dto/ingest-test-run-results.dto';
import { UpdateTestRunAutomationConfigurationDto } from './dto/update-test-run-automation-configuration.dto';
import { UpdateTestRunItemDto } from './dto/update-test-run-item.dto';
import { UpdateTestRunDto } from './dto/update-test-run.dto';
import { TestRunArtifact } from '../test-execution/domain/test-run-artifact.entity';
import { TestRunAutomationConfig } from '../test-execution/domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../test-execution/domain/test-run-configured-test-case.entity';
import { TestRunExecution } from '../test-execution/domain/test-run-execution.entity';
import { TestRunIngest } from '../test-execution/domain/test-run-ingest.entity';
import { TestRunItem } from '../test-execution/domain/test-run-item.entity';
import { buildTestRunItemBlueprint } from './test-run-item.factory';
import { TestRunNotificationService } from './test-run-notification.service';
import { buildRowTcRefId, normalizeSourceRefId, parseOutlineRowRef } from './test-run-reference';
import { TestRunSnapshot } from '../test-execution/domain/test-run-snapshot.entity';
import { TestRun } from '../test-execution/domain/test-run.entity';
import {
  TestRunItemUpdateResult,
  ItemUpdateAuthContext,
  JWT_ITEM_UPDATE_CONTEXT,
  deriveOutlineParentStatus,
  GithubDispatchContext,
  snapshotTestRun,
  getSnapshotBackground,
} from '../test-execution/domain/test-run-support';
import { TestRunReader } from '../test-execution/domain/test-run-reader';
import { IngestResultParsers } from '../test-execution/domain/ingest-result-parsers';
import { ManualExecutionState } from '../test-execution/domain/manual-execution-state';
import { ExecutionPlanning } from '../test-execution/domain/execution-planning';
import { GithubBuilds } from '../test-execution/domain/github-builds';
import { GithubDispatchPlanner } from '../test-execution/domain/github-dispatch-planner';
import { AutomatedIngest } from '../test-execution/domain/automated-ingest';

export { countExecutableScenarios, deriveOutlineParentStatus } from '../test-execution/domain/test-run-support';

@Injectable()
export class TestRunsService {
  private readonly logger = new Logger(TestRunsService.name);

  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
    @InjectRepository(TestRunSnapshot)
    private readonly snapshotRepo: Repository<TestRunSnapshot>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly catalog: ExecutionCatalogFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly storage: StorageService,
    private readonly githubService: GithubService,
    private readonly dataSource: DataSource,
    private readonly reader: TestRunReader,
    private readonly parsers: IngestResultParsers,
    private readonly manualState: ManualExecutionState,
    private readonly planning: ExecutionPlanning,
    private readonly githubBuilds: GithubBuilds,
    private readonly dispatchPlanner: GithubDispatchPlanner,
    private readonly ingest: AutomatedIngest,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly usersService?: IdentityFacade,
    @Optional() private readonly testRunReports?: TestRunReportLifecycle,
  ) {}

  async addOutlineExecutionItem(
    runId: number,
    executionId: number,
    rowRef: string,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<{ itemId: number }> {
    const parsed = parseOutlineRowRef(rowRef);
    const result = await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      if (run.executionMode !== 'automated') {
        throw new BadRequestException('Outline row membership is only available for automated runs');
      }
      const execution = await em.findOne(TestRunExecution, {
        where: { id: executionId, testRunId: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!execution) throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
      this.planning.assertDraftExecution(execution);

      const items = await em.find(TestRunItem, {
        where: { testRunExecutionId: executionId, testRunId: runId },
        order: { id: 'ASC' },
      });
      const snapshots = await em.find(TestRunSnapshot, {
        where: { testRunId: runId, testRunExecutionId: executionId },
        order: { id: 'ASC' },
      });
      const matchingSnapshots = snapshots.filter(
        (snapshot) => normalizeSourceRefId(snapshot.snapshotRefId) === parsed.refId,
      );
      if (matchingSnapshots.length === 0) {
        throw new NotFoundException(`Outline ${parsed.refId} not found in execution #${executionId}`);
      }
      if (matchingSnapshots.length > 1) {
        throw new ConflictException(`Outline ${parsed.refId} is ambiguous in execution #${executionId}`);
      }
      const snapshot = matchingSnapshots[0];
      if (snapshot.testCaseId == null) {
        throw new BadRequestException(`Outline ${parsed.refId} has no source test case`);
      }

      const rawContent = extractRawContent(snapshot.snapshotSteps);
      const expanded = expandScenarioOutline(rawContent);
      if (!expanded) {
        throw new BadRequestException(`Test case ${parsed.refId} is not a Scenario Outline`);
      }
      const row = expanded.rows.find((candidate) => candidate.outlineIdx === parsed.outlineIdx);
      if (!row) throw new BadRequestException(`Examples row ${rowRef} is not present in the execution snapshot`);

      const outlineParents = items.filter(
        (item) => item.parentOutlineId == null && item.tcRefId == null && item.testRunSnapshotId === snapshot.id,
      );
      if (outlineParents.length > 1) {
        throw new ConflictException(`Outline ${parsed.refId} has multiple parents in execution #${executionId}`);
      }
      let matchingParent = outlineParents[0];
      if (!matchingParent) {
        matchingParent = await em.save(em.create(TestRunItem, {
          testRunId: runId,
          testRunExecutionId: executionId,
          testCaseId: snapshot.testCaseId,
          testRunSnapshotId: snapshot.id,
          snapshotTags: snapshot.snapshotTags,
          snapshotFolderId: snapshot.snapshotFolderId,
          snapshotBackground: snapshot.snapshotBackground ?? null,
          executionStatus: 'not_executed',
          assignedTo: null,
          notes: null,
          stepStatuses: null,
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
          snapshotTitle: snapshot.snapshotTitle,
          snapshotSteps: { rawContent },
          snapshotStepsList: parseStepsWithTables(rawContent),
        }));
      }

      const childRef = buildRowTcRefId(parsed.refId, row.outlineIdx)!;
      const existing = items.find((item) => item.parentOutlineId === matchingParent.id && item.tcRefId === childRef);
      if (existing) return existing.id;

      const child = em.create(TestRunItem, {
        testRunId: runId,
        testRunExecutionId: executionId,
        testCaseId: matchingParent.testCaseId,
        testRunSnapshotId: matchingParent.testRunSnapshotId,
        snapshotTags: matchingParent.snapshotTags,
        snapshotFolderId: matchingParent.snapshotFolderId,
        snapshotBackground: matchingParent.snapshotBackground ?? null,
        executionStatus: 'not_executed',
        assignedTo: null,
        notes: null,
        stepStatuses: null,
        parentOutlineId: matchingParent.id,
        outlineIdx: row.outlineIdx,
        tcRefId: childRef,
        snapshotTitle: row.title,
        snapshotSteps: { rawContent: row.rawContent },
        snapshotStepsList: row.steps,
      });
      const saved = await em.save(child);
      return saved.id;
    });
    this.auditLog?.log('TestRun', runId, null, 'updated', actor, {
      action: 'outline_execution_item_added',
      executionId,
      rowRef,
      itemId: result,
    });
    return { itemId: result };
  }

  async removeOutlineExecutionItem(
    runId: number,
    executionId: number,
    itemId: number,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      if (run.executionMode !== 'automated') {
        throw new BadRequestException('Outline row membership is only available for automated runs');
      }
      const execution = await em.findOne(TestRunExecution, {
        where: { id: executionId, testRunId: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!execution) throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
      this.planning.assertDraftExecution(execution);
      const item = await em.findOne(TestRunItem, { where: { id: itemId, testRunId: runId, testRunExecutionId: executionId } });
      if (!item) throw new NotFoundException(`Execution item #${itemId} not found`);
      if (item.parentOutlineId == null || item.outlineIdx == null) {
        throw new BadRequestException('Only outline child items can be removed from execution membership');
      }
      await em.delete(TestRunItem, { id: itemId });
    });
    this.auditLog?.log('TestRun', runId, null, 'updated', actor, {
      action: 'outline_execution_item_removed',
      executionId,
      itemId,
    });
  }

  async create(projectId: number, dto: CreateTestRunDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    if (!dto.testCaseIds?.length) {
      throw new BadRequestException('At least one test case must be selected');
    }

    const selectedTestCaseIds = [...new Set(dto.testCaseIds)];
    const testCases = await this.catalog.snapshots(selectedTestCaseIds);
    const validIds = new Set(testCases.map((tc) => tc.id));
    const invalid = selectedTestCaseIds.filter((id) => !validIds.has(id));
    if (invalid.length) {
      throw new NotFoundException(`Test cases not found: ${invalid.join(', ')}`);
    }
    this.planning.assertTestCasesRunnable(testCases);
    const outlineSelections = this.planning.validateOutlineSelections(testCases, dto.outlineSelections);

    let testSuiteId = dto.testSuiteId ?? null;
    if (testSuiteId) {
      const suite = await this.catalog.suite({ id: testSuiteId, projectId });
      if (!suite) {
        throw new NotFoundException(`Test suite #${testSuiteId} not found`);
      }
    } else {
      const defaultSuite = await this.catalog.suite({ projectId, defaultOnly: true });
      testSuiteId = defaultSuite?.id ?? null;
    }

    const testSuiteWorkflowId = dto.testSuiteWorkflowId ?? null;
    if (testSuiteWorkflowId) {
      const workflow = await this.catalog.workflow(testSuiteWorkflowId, testSuiteId ?? undefined);
      if (!workflow) throw new NotFoundException(`Workflow #${testSuiteWorkflowId} not found for selected suite`);
    }
    let executionLayout: ExecutionLayout | null = null;
    if (dto.executionMode === 'automated') {
      if (!dto.executionLayout) {
        throw new BadRequestException('Execution layout is required for automated test runs');
      }
      executionLayout = this.planning.validateExecutionLayoutForSave(
        dto.executionLayout as ExecutionLayout,
        projectId,
        testCases,
        selectedTestCaseIds,
        dto.outlineSelections ?? [],
      );
    }
    const selectedWorkflow = testSuiteWorkflowId
      ? await this.catalog.workflow(testSuiteWorkflowId)
      : null;
    const project = dto.executionMode === 'automated'
      ? await this.catalog.projectDispatchConfiguration(projectId)
      : null;

    const savedRunId = await this.dataSource.transaction(async (em) => {
      const savedRun = await em.save(em.create(TestRun, {
        name: dto.name,
        description: dto.description ?? null,
        status: dto.executionMode === 'automated' ? 'created' : 'not_started',
        projectId,
        testSuiteId,
        testSuiteWorkflowId,
        executionMode: dto.executionMode ?? 'manual',
        scope: dto.scope ?? 'subset',
        scopeFilter: dto.scopeFilter ?? null,
        branch: dto.branch ?? null,
        commit: dto.commit ?? null,
      }));

      if (dto.executionMode === 'automated') {
        const automationBranch = dto.branch?.trim() || selectedWorkflow?.defaultBranch?.trim() || DEFAULT_GITHUB_BRANCH;
        await em.save(em.create(TestRunAutomationConfig, {
          testRunId: savedRun.id,
          testSuiteWorkflowId,
          branch: automationBranch,
          commit: dto.commit?.trim() || null,
          version: 1,
          outlineSelections: dto.outlineSelections ?? [],
          executionLayout,
        }));
        await em.save(selectedTestCaseIds.map((testCaseId) =>
          em.create(TestRunConfiguredTestCase, { testRunId: savedRun.id, testCaseId }),
        ));
      }

      const execution = await em.save(em.create(TestRunExecution, {
        testRunId: savedRun.id,
        executionIndex: 1,
        status: savedRun.status,
        trigger: 'manual',
        branch: savedRun.branch ?? null,
        commit: savedRun.commit ?? null,
        configurationVersion: dto.executionMode === 'automated' ? 1 : null,
        testSuiteWorkflowId: dto.executionMode === 'automated' ? testSuiteWorkflowId : null,
        workflowName: dto.executionMode === 'automated' ? selectedWorkflow?.name ?? null : null,
        githubRepoOwner: dto.executionMode === 'automated' ? project?.githubRepoOwner?.trim() || null : null,
        githubRepoName: dto.executionMode === 'automated' ? selectedWorkflow?.githubRepoName?.trim() || null : null,
        githubWorkflowFile: dto.executionMode === 'automated' ? selectedWorkflow?.workflowFile ?? null : null,
        createdByUserId: actor.id ?? null,
      }));
      savedRun.currentExecutionId = execution.id;
      await em.save(savedRun);

      const snapshots = testCases.map((tc) =>
        em.create(TestRunSnapshot, {
          testRunId: savedRun.id,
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
      const savedSnapshots = await em.save(snapshots);
      const snapshotByTestCaseId = new Map<number, TestRunSnapshot>(
        savedSnapshots
          .filter((snapshot) => snapshot.testCaseId != null)
          .map((snapshot) => [snapshot.testCaseId as number, snapshot]),
      );

      await this.planning.saveExpandedItems(
        testCases,
        snapshotByTestCaseId,
        (data) => em.create(TestRunItem, data as Partial<TestRunItem>),
        (data) => em.save(data),
        (data) => em.save(data),
        savedRun.id,
        execution.id,
        outlineSelections,
      );

      return savedRun.id;
    });

    const result = await this.reader.findOne(savedRunId);
    this.auditLog?.log('TestRun', result.id, result.projectId, 'created', actor, {
      after: snapshotTestRun(result),
      testCaseIds: selectedTestCaseIds,
    });
    return result;
  }

  async update(id: number, dto: UpdateTestRunDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    const run = await this.reader.findOne(id);
    const before = snapshotTestRun(run);

    if (dto.status && run.executionMode === 'automated') {
      throw new BadRequestException('Automated run status is reported by the automation pipeline');
    }
    if (run.executionMode === 'automated' && (dto.name !== undefined || dto.description !== undefined)) {
      throw new BadRequestException('Update automated run metadata through the automation configuration endpoint');
    }
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('Test run name is required');
      run.name = name;
    }
    if (dto.description !== undefined) run.description = dto.description?.trim() || null;
    if (dto.status !== undefined) run.status = dto.status;
    await this.runRepo.save(run);
    if (dto.status && run.currentExecutionId) {
      await this.executionRepo.update({ id: run.currentExecutionId }, { status: dto.status });
    }
    const updated = await this.reader.findOne(id);
    const after = snapshotTestRun(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  async updateAutomationConfiguration(
    id: number,
    dto: UpdateTestRunAutomationConfigurationDto,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestRunAutomationConfiguration> {
    const sourceRun = await this.runRepo.findOne({ where: { id } });
    if (!sourceRun) throw new NotFoundException(`Test run #${id} not found`);
    const before = await this.planning.getAutomationConfiguration(id);
    const normalizedName = dto.name.trim();
    const normalizedDescription = dto.description?.trim() || null;
    const normalizedBranch = dto.branch.trim();
    const normalizedCommit = dto.commit?.trim() || null;
    const selectedTestCaseIds = [...new Set(dto.testCaseIds)];

    if (!normalizedName) throw new BadRequestException('Test run name is required');
    if (!normalizedBranch) throw new BadRequestException('Branch or tag is required');

    await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${id} not found`);
      if (run.executionMode !== 'automated' || !run.testSuiteId) {
        throw new BadRequestException('Only automated test runs have automation configuration');
      }
      const config = await em.findOne(TestRunAutomationConfig, {
        where: { testRunId: id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!config) throw new NotFoundException(`Automation configuration for test run #${id} not found`);
      if (config.version !== dto.expectedVersion) {
        throw new ConflictException('Automation configuration changed since it was opened. Reload the latest settings.');
      }

      const workflow = await this.catalog.workflow(dto.testSuiteWorkflowId, run.testSuiteId, this.transactions.current());
      if (!workflow) throw new NotFoundException(`Workflow #${dto.testSuiteWorkflowId} not found for this test suite`);
      if (!workflow.githubRepoName?.trim() || !workflow.workflowFile?.trim()) {
        throw new BadRequestException('Selected workflow must have a GitHub repository and workflow file');
      }

      const testCases = await this.catalog.snapshots(selectedTestCaseIds, this.transactions.current());
      const foundIds = new Set(testCases.map((testCase) => testCase.id));
      const missingIds = selectedTestCaseIds.filter((testCaseId) => !foundIds.has(testCaseId));
      if (missingIds.length) throw new NotFoundException(`Test cases not found: ${missingIds.join(', ')}`);
      const invalidCases = testCases.filter((testCase) =>
        testCase.projectId !== run.projectId ||
        testCase.isEmbedded ||
        testCase.folder?.testSuiteId !== run.testSuiteId,
      );
      if (invalidCases.length) {
        throw new BadRequestException('All configured test cases must be non-embedded cases from the test run suite');
      }
      this.planning.assertTestCasesRunnable(testCases);
      this.planning.validateOutlineSelections(testCases, dto.outlineSelections);

      const nextOutlineSelections = dto.outlineSelections ?? config.outlineSelections ?? [];
      let executionLayout: ExecutionLayout | null = config.executionLayout ?? null;
      if (dto.executionLayout !== undefined) {
        if (dto.executionLayout == null) {
          throw new BadRequestException('Execution layout is required for automated test runs');
        }
        executionLayout = this.planning.validateExecutionLayoutForSave(
          dto.executionLayout as ExecutionLayout,
          run.projectId,
          testCases,
          selectedTestCaseIds,
          nextOutlineSelections,
        );
      } else if (executionLayout) {
        executionLayout = this.planning.validateExecutionLayoutForSave(
          executionLayout,
          run.projectId,
          testCases,
          selectedTestCaseIds,
          nextOutlineSelections,
        );
      } else {
        throw new BadRequestException('Execution layout is required for automated test runs');
      }

      await em.update(TestRun, id, { name: normalizedName, description: normalizedDescription });
      await em.update(TestRunAutomationConfig, { testRunId: id }, {
        testSuiteWorkflowId: workflow.id,
        branch: normalizedBranch,
        commit: normalizedCommit,
        version: config.version + 1,
        outlineSelections: nextOutlineSelections,
        executionLayout,
      });
      await em.delete(TestRunConfiguredTestCase, { testRunId: id });
      await em.insert(TestRunConfiguredTestCase, selectedTestCaseIds.map((testCaseId) => ({
        testRunId: id,
        testCaseId,
      })));
    });

    const after = await this.planning.getAutomationConfiguration(id);
    const previousIds = new Set(before.testCaseIds);
    const nextIds = new Set(after.testCaseIds);
    this.auditLog?.log('TestRun', id, sourceRun.projectId, 'updated', actor, {
      action: 'automation_configuration_updated',
      configurationVersion: { before: before.version, after: after.version },
      changes: computeDiff(
        { name: before.name, description: before.description, workflowId: before.testSuiteWorkflowId, branch: before.branch, commit: before.commit },
        { name: after.name, description: after.description, workflowId: after.testSuiteWorkflowId, branch: after.branch, commit: after.commit },
      ),
      addedTestCaseIds: after.testCaseIds.filter((testCaseId) => !previousIds.has(testCaseId)),
      removedTestCaseIds: before.testCaseIds.filter((testCaseId) => !nextIds.has(testCaseId)),
    });
    return after;
  }

  async remove(id: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const run = await this.reader.findOne(id);
    const before = snapshotTestRun(run);
    const { id: runId, projectId } = run;
    // Artifacts span every execution of the run, not just the current one.
    const artifacts = await this.artifactRepo
      .createQueryBuilder('artifact')
      .innerJoin('artifact.testRunItem', 'item')
      .where('item.testRunId = :id', { id })
      .getMany();
    for (const artifact of artifacts) {
      await this.storage.delete(artifact.storedName);
    }
    await this.testRunReports?.deleteForTestRun(id);
    await this.runRepo.remove(run);
    this.auditLog?.log('TestRun', runId, projectId, 'deleted', actor, { before });
  }

  async syncSnapshots(
    id: number,
    mode: 'all' | 'not_executed_only',
    actor: AuditActor = { id: null, sub: null },
    executionId?: number,
  ): Promise<TestRun> {
    const run = await this.reader.findOne(id, executionId);
    const execution = run.currentExecution ?? null;
    const before = snapshotTestRun(run);

    const itemsByCaseId = new Map<number, TestRunItem[]>();
    for (const item of run.items) {
      const group = itemsByCaseId.get(item.testCaseId) ?? [];
      group.push(item);
      itemsByCaseId.set(item.testCaseId, group);
    }
    const testCaseIds = [...itemsByCaseId.entries()]
      .filter(([, items]) => mode === 'all' || items.every((item) => item.executionStatus === 'not_executed'))
      .map(([testCaseId]) => testCaseId);

    if (!testCaseIds.length) return run;

    const testCases = await this.catalog.snapshots(testCaseIds);
    let syncedItemCount = 0;

    for (const tc of testCases) {
      const existingItems = itemsByCaseId.get(tc.id) ?? [];
      const snapshotPayload = {
        snapshotRefId: normalizeSourceRefId(tc.refId),
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotBackground: getSnapshotBackground(tc),
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      };
      const existingSnapshotId = existingItems.find((item) => item.testRunSnapshotId)?.testRunSnapshotId ?? null;
      let snapshot = existingSnapshotId
        ? await this.snapshotRepo.findOne({ where: { id: existingSnapshotId, testRunId: run.id } })
        : null;
      if (snapshot) {
        Object.assign(snapshot, snapshotPayload);
      } else {
        snapshot = this.snapshotRepo.create({
          testRunId: run.id,
          testRunExecutionId: execution?.id ?? existingItems[0]?.testRunExecutionId,
          testCaseId: tc.id,
          ...snapshotPayload,
        });
      }
      snapshot = await this.snapshotRepo.save(snapshot);

      const blueprint = buildTestRunItemBlueprint(
        run.id,
        execution?.id ?? existingItems[0]?.testRunExecutionId!,
        tc,
        snapshot,
      );
      const structuralFields = (source: any) => ({
        testRunSnapshotId: snapshot.id,
        snapshotTitle: source.snapshotTitle,
        snapshotSteps: source.snapshotSteps,
        snapshotStepsList: source.snapshotStepsList,
        snapshotTags: source.snapshotTags,
        snapshotFolderId: source.snapshotFolderId,
        snapshotBackground: source.snapshotBackground ?? null,
        outlineIdx: source.outlineIdx ?? null,
        tcRefId: source.tcRefId ?? null,
      });
      const resetResults = (item: TestRunItem) => {
        if (mode !== 'all') return;
        Object.assign(item, {
          executionStatus: 'not_executed',
          stepStatuses: null,
          notes: null,
          duration: null,
          errorLog: null,
          errorStack: null,
          retryCount: 0,
          attachments: null,
          jiraTicketId: null,
          jiraCommentId: null,
          jiraPostedAt: null,
        });
      };

      const outlineParent = blueprint.children.length > 0 || blueprint.parent.tcRefId == null;
      let parent = outlineParent
        ? existingItems.find((item) => item.parentOutlineId == null && item.tcRefId == null)
        : existingItems.find((item) => item.tcRefId === blueprint.parent.tcRefId);
      if (parent) {
        Object.assign(parent, structuralFields(blueprint.parent), { parentOutlineId: null });
        resetResults(parent);
        parent = await this.itemRepo.save(parent);
      } else {
        parent = await this.itemRepo.save(this.itemRepo.create(blueprint.parent as Partial<TestRunItem>));
      }

      const retainedIds = new Set<number>([parent.id]);
      for (const childBlueprint of blueprint.children) {
        let child = existingItems.find((item) => item.tcRefId === childBlueprint.tcRefId);
        if (child) {
          Object.assign(child, structuralFields(childBlueprint), { parentOutlineId: parent.id });
          resetResults(child);
          child = await this.itemRepo.save(child);
        } else {
          child = await this.itemRepo.save(this.itemRepo.create({
            ...childBlueprint,
            parentOutlineId: parent.id,
          } as Partial<TestRunItem>));
        }
        retainedIds.add(child.id);
      }

      const obsolete = existingItems
        .filter((item) => !retainedIds.has(item.id))
        .sort((a, b) => Number(b.parentOutlineId != null) - Number(a.parentOutlineId != null));
      for (const item of obsolete) {
        for (const artifact of item.artifacts ?? []) await this.storage.delete(artifact.storedName);
        await this.itemRepo.remove(item);
      }
      syncedItemCount += retainedIds.size;
    }

    if (mode === 'all' && execution) {
      execution.status = run.executionMode === 'manual' ? 'not_started' : 'created';
      execution.startedAt = null;
      execution.finishedAt = null;
      execution.callbackReceivedAt = null;
      execution.githubRunId = null;
      execution.githubWorkflowUrl = null;
      execution.githubCheckRunId = null;
      execution.githubActorUserId = null;
      await this.executionRepo.save(execution);
      await this.manualState.persistCurrentExecutionMirror(run, execution);
    }

    const updated = await this.reader.findOne(id, executionId);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'sync_snapshots',
      mode,
      syncedItemCount,
      before,
      after,
      changes: computeDiff(before, after),
    });
    return updated;
  }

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
        caseIds = [...new Set(sourceItems.map((item) => item.testCaseId))];
      }

      if (!caseIds.length) throw new BadRequestException('At least one test case must be configured');

      const testCasesToValidate = caseIds.length
        ? await this.catalog.runnableDefinitions(caseIds, this.transactions.current())
        : [];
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

  async listExecutions(
    runId: number,
    query?: { page?: number; limit?: number; index?: number },
  ): Promise<{ data: TestRunExecution[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const run = await this.runRepo.findOne({ where: { id: runId } });
    if (!run) throw new NotFoundException(`Test run #${runId} not found`);

    const page = query?.page ?? 1;
    const limit = Math.min(query?.limit ?? 5, 50);
    const skip = (page - 1) * limit;
    const where: FindOptionsWhere<TestRunExecution> = { testRunId: runId };
    if (query?.index != null) where.executionIndex = query.index;

    const [data, total] = await this.executionRepo.findAndCount({
      where,
      order: { executionIndex: 'DESC' },
      take: limit,
      skip,
    });
    for (const execution of data) {
      const items = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
      execution.summary = this.reader.computeExecutionSummary(items);
    }
    await this.reader.attachIngestDiagnostics(data);
    return { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  async findExecution(runId: number, executionId: number): Promise<TestRunExecution> {
    const run = await this.runRepo.findOne({ where: { id: runId }, select: ['id', 'projectId'] });
    if (!run) throw new NotFoundException(`Test run #${runId} not found`);
    const execution = await this.executionRepo.findOne({
      where: { id: executionId, testRunId: runId },
    });
    if (!execution) {
      throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
    }
    execution.items = await this.reader.loadExecutionItems(execution.id);
    execution.summary = this.reader.computeExecutionSummary(execution.items);
    await this.reader.attachIngestDiagnostics([execution]);
    await this.reader.attachIngestHistory([execution]);
    await this.reader.attachExecutionPlan(execution, run.projectId);
    return execution;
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

  /** POSTs the workflow_dispatch. Throws before anything is persisted if GitHub rejects it. */
  private async sendGithubDispatch(
    run: TestRun,
    ctx: GithubDispatchContext,
    executionIndex: number,
  ): Promise<void> {
    const testsaurusTestCases = ctx.testCaseRefs.join(',');
    const inputs: Record<string, string> = {
      testsaurusRunId: String(run.id),
      testsaurusRunName: this.githubBuilds.buildGithubRunName(run, executionIndex),
      testsaurusProjectId: String(run.projectId),
      testsaurusSuiteId: String(ctx.suiteId),
      testsaurusTestCases,
      testsaurusExecutionId: String(ctx.executionId ?? run.currentExecutionId ?? ''),
    };
    if (ctx.jobPlanYaml && ctx.jobPlanKey) {
      inputs.testsaurusJobConfig = ctx.jobPlanYaml;
      inputs.testsaurusJobConfigKey = ctx.jobPlanKey;
    }
    const dispatchResponse = await fetch(
      `${this.githubService.apiBase(ctx.githubToken)}/repos/${ctx.repoOwner}/${ctx.repoName}/actions/workflows/${encodeURIComponent(ctx.workflowPath)}/dispatches`,
      {
        method: 'POST',
        headers: this.githubService.headers(ctx.githubToken),
        body: JSON.stringify({
          ref: ctx.branch,
          inputs,
        }),
      },
    );
    if (!dispatchResponse.ok) {
      const errorText = await dispatchResponse.text();
      throw new BadRequestException(`GitHub workflow dispatch failed: ${errorText}`);
    }
  }

  private async freezeExecutionForDispatch(
    runId: number,
    executionId: number,
    ctx: GithubDispatchContext,
    actor: AuditActor,
    trigger: TestRunExecutionTrigger = 'github',
  ): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      const execution = await em.findOne(TestRunExecution, {
        where: { id: executionId, testRunId: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!execution) throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
      await this.githubBuilds.assertGithubBuildSlotAvailable(em, runId, execution.id);
      if (isActiveGithubBuildStatus(execution.status)) {
        throw new ConflictException(this.githubBuilds.activeGithubBuildMessage(execution));
      }
      this.planning.assertDraftExecution(execution);
      const items = await em.find(TestRunItem, { where: { testRunExecutionId: executionId, testRunId: runId } });
      const executableCount = items.filter((item) =>
        item.parentOutlineId != null || !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps)),
      ).length;
      if (executableCount === 0) {
        throw new BadRequestException('At least one selected executable scenario row is required before dispatch');
      }
      Object.assign(execution, {
        branch: ctx.branch,
        commit: ctx.commit,
        configurationVersion: ctx.configurationVersion,
        testSuiteWorkflowId: ctx.workflowId,
        workflowName: ctx.workflowName,
        githubRepoOwner: ctx.repoOwner,
        githubRepoName: ctx.repoName,
        githubWorkflowFile: ctx.workflowPath,
        jobPlanKey: ctx.jobPlanKey,
        jobPlanYaml: ctx.jobPlanYaml,
        trigger,
        status: 'pending',
        startedAt: new Date(),
        finishedAt: null,
        callbackReceivedAt: null,
        githubActorUserId: actor.id,
        githubDispatchAttempt: uuidv4(),
        githubRunId: null,
        githubWorkflowUrl: null,
      });
      await em.save(execution);
      await em.update(TestRun, runId, {
        status: execution.status,
        branch: execution.branch,
        commit: execution.commit,
        startedAt: execution.startedAt,
        finishedAt: null,
        callbackReceivedAt: null,
        githubRunId: null,
        githubWorkflowUrl: null,
        githubActorUserId: actor.id,
      });
    });
  }

  private async markDispatchFailed(runId: number, executionId: number): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      const execution = await em.findOne(TestRunExecution, { where: { id: executionId, testRunId: runId } });
      if (!execution || execution.status !== 'pending') return;
      execution.status = 'failed';
      execution.finishedAt = new Date();
      await em.save(execution);
      await em.update(TestRun, runId, { status: 'failed', finishedAt: execution.finishedAt });
    });
  }

  /**
   * Marks the execution the dispatch is expected to report into. The correlated
   * githubRunId is what routes the eventual ingest back to THIS execution, so a
   * re-run of an older build does not land on the current one.
   */
  private async markExecutionDispatched(
    run: TestRun,
    execution: TestRunExecution,
    ctx: GithubDispatchContext,
    actor: AuditActor,
  ): Promise<void> {
    execution.branch = ctx.branch;
    execution.commit = ctx.commit;
    execution.configurationVersion = ctx.configurationVersion;
    execution.testSuiteWorkflowId = ctx.workflowId;
    execution.workflowName = ctx.workflowName;
    execution.githubRepoOwner = ctx.repoOwner;
    execution.githubRepoName = ctx.repoName;
    execution.githubWorkflowFile = ctx.workflowPath;
    execution.jobPlanKey = ctx.jobPlanKey;
    execution.jobPlanYaml = ctx.jobPlanYaml;
    execution.status = 'pending';
    execution.startedAt = new Date();
    execution.finishedAt = null;
    execution.callbackReceivedAt = null;
    execution.githubActorUserId = actor.id;
    // githubRunId/WorkflowUrl are filled in by the background correlation below;
    // a re-run must not inherit the previous build's ids in the meantime.
    execution.githubRunId = null;
    execution.githubWorkflowUrl = null;

    await this.executionRepo.save(execution);
    // No-ops for a historical execution — the run mirrors the current build only.
    await this.manualState.persistCurrentExecutionMirror(run, execution);

    // Correlation and the check-run are two more GitHub round trips. Kept off
    // the request path so the UI gets its new execution immediately; polling
    // picks the ids up. Retried because a just-dispatched run often is not
    // listed yet — which also made the old inline single-shot lookup miss.
    void this.githubBuilds.correlateGithubRun(run.id, execution.id, ctx);
  }

  /**
   * Dispatches the workflow as a NEW execution of the SAME run: previous builds
   * are retained as history instead of being overwritten in place.
   */
  async dispatchToGithub(
    id: number,
    actor: AuditActor = { id: null, sub: null },
    opts?: { trigger?: TestRunExecutionTrigger },
  ): Promise<TestRun> {
    const trigger = opts?.trigger ?? 'github';
    let run = await this.reader.findOne(id);
    let ctx = await this.dispatchPlanner.resolveGithubDispatchContext(run, actor);

    // A run that has never been triggered already owns an empty execution #1 —
    // dispatch into it instead of stranding it behind a fresh #2.
    const pristine = run.currentExecution;
    const reuseExisting = !!pristine && this.planning.isUntriggeredExecution(pristine);

    const before = snapshotTestRun(run);
    if (reuseExisting) {
      await this.ingest.synchronizePristineAutomatedExecution(id, ctx);
      run = await this.reader.findOne(id);
      ctx = await this.dispatchPlanner.resolveGithubDispatchContext(run, actor, run.currentExecution!);
    } else {
      run = await this.startNewExecution(id, actor, { trigger, automationContext: ctx });
      ctx = await this.dispatchPlanner.resolveGithubDispatchContext(run, actor, run.currentExecution);
    }
    const execution = run.currentExecution!;
    if (reuseExisting) execution.trigger = trigger;
    await this.freezeExecutionForDispatch(id, execution.id, ctx, actor, trigger);
    ctx.executionId = execution.id;
    try {
      await this.sendGithubDispatch(run, ctx, execution.executionIndex);
    } catch (error) {
      // A GitHub HTTP rejection did not start a workflow, so the slot can be
      // released. A network error may have been accepted upstream; keep the
      // reservation so a retry cannot dispatch a second build.
      if (error instanceof BadRequestException) {
        await this.markDispatchFailed(id, execution.id);
      }
      throw error;
    }
    void this.githubBuilds.correlateGithubRun(id, execution.id, ctx);
    const dispatchedRun = await this.reader.findOne(id);

    const updated = await this.reader.findOne(run.id);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'github_dispatch',
      before,
      after,
      changes: computeDiff(before, after),
      executionIndex: execution.executionIndex,
      // Distinguishes "filled in the run's first, empty build" from "opened a
      // new one", which is otherwise invisible in the log.
      reusedExecution: reuseExisting,
      configurationVersion: ctx.configurationVersion,
      github: {
        repoOwner: ctx.repoOwner,
        repoName: ctx.repoName,
        branch: ctx.branch,
        workflowPath: ctx.workflowPath,
      },
    });
    return updated;
  }

  /** Retry only current failures via GitHub's native failed-jobs rerun API. */
  async rerunGithubBuild(
    id: number,
    actor: AuditActor = { id: null, sub: null },
    executionId?: number,
  ): Promise<TestRun> {
    const run = await this.reader.findOne(id, executionId);
    const execution = run.currentExecution;
    if (!execution) {
      throw new BadRequestException('Test run has no execution to re-run');
    }
    if (execution.id !== run.currentExecutionId) throw new BadRequestException('Only the current build can retry failures');
    if (!execution.commit || !execution.jobPlanYaml) {
      throw new BadRequestException('This build has no saved plan or source revision. Start a new build before retrying failures.');
    }
    if (!execution.githubRunId) {
      throw new BadRequestException('This build is not linked to a GitHub workflow run yet. Trigger a build or wait for correlation.');
    }
    const failedCount = run.items.filter((item) => this.planning.isExecutableFailure(item)).length;
    if (!failedCount) throw new BadRequestException('No failed scenarios to retry');
    const ctx = await this.dispatchPlanner.resolveGithubDispatchContext(run, actor, execution);
    const githubRun = await this.githubService.getWorkflowRun(
      ctx.repoOwner,
      ctx.repoName,
      ctx.githubToken,
      execution.githubRunId,
    );
    if (['queued', 'in_progress', 'waiting', 'requested', 'pending'].includes(githubRun.status)) {
      throw new BadRequestException('GitHub workflow run is still in progress');
    }
    const before = snapshotTestRun(run);
    const previousStatus = execution.status;
    const previousFinishedAt = execution.finishedAt;
    await this.dataSource.transaction(async (em) => {
      const lockedRun = await em.findOne(TestRun, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!lockedRun) throw new NotFoundException(`Test run #${id} not found`);
      await this.githubBuilds.assertGithubBuildSlotAvailable(em, id);
      const lockedExecution = await em.findOne(TestRunExecution, {
        where: { id: execution.id, testRunId: id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedExecution) throw new NotFoundException(`Execution #${execution.id} not found for test run #${id}`);
      if (isActiveGithubBuildStatus(lockedExecution.status)) {
        throw new ConflictException(this.githubBuilds.activeGithubBuildMessage(lockedExecution));
      }
      lockedExecution.status = 'running';
      lockedExecution.finishedAt = null;
      await em.save(lockedExecution);
      execution.status = 'running';
      execution.finishedAt = null;
      await em.update(TestRun, id, { status: 'running', finishedAt: null });
    });
    try {
      await this.githubService.rerunFailedJobs(
        ctx.repoOwner,
        ctx.repoName,
        ctx.githubToken,
        execution.githubRunId,
      );
    } catch (error) {
      // A GitHub HTTP rejection did not start the rerun, so the previous
      // terminal status can come back. A network error may have been accepted;
      // keep the running reservation so a retry cannot start a second one.
      if (error instanceof HttpException) {
        await this.githubBuilds.restoreExecutionAfterGithubRejection(run, execution, previousStatus, previousFinishedAt);
      }
      throw error;
    }

    await this.executionRepo.save(execution);
    await this.manualState.persistCurrentExecutionMirror(run, execution);

    const updated = await this.reader.findOne(run.id, executionId);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'github_rerun',
      before,
      after,
      changes: computeDiff(before, after),
      executionIndex: execution.executionIndex,
      configurationVersion: execution.configurationVersion,
      github: {
        repoOwner: ctx.repoOwner,
        repoName: ctx.repoName,
        branch: ctx.branch,
        workflowPath: ctx.workflowPath,
      },
    });
    return updated;
  }

  /** Asks GitHub to cancel the active linked workflow run and holds the build slot until it confirms. */
  async stopGithubBuild(
    id: number,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestRun> {
    const active = await this.githubBuilds.findActiveGithubExecution(id);
    if (!active) throw new BadRequestException('No GitHub build is active for this test run');
    if (!active.githubRunId || !active.githubRepoOwner || !active.githubRepoName) {
      throw new BadRequestException('This build is not linked to a GitHub workflow run yet. Wait for the workflow link before stopping.');
    }
    if (!actor.id) throw new BadRequestException('Authenticated user is required to stop a GitHub build');
    const githubToken = await this.usersService.resolveGithubToken(actor.id);
    if (!githubToken) {
      throw new BadRequestException('GitHub Personal Access Token is not configured. Set it in Settings → Integrations.');
    }

    const previousStatus = active.status;
    const previousFinishedAt = active.finishedAt;
    let sendCancel = false;
    if (previousStatus !== 'stopping') {
      await this.dataSource.transaction(async (em) => {
        const lockedRun = await em.findOne(TestRun, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!lockedRun) throw new NotFoundException(`Test run #${id} not found`);
        const locked = await em.findOne(TestRunExecution, {
          where: { id: active.id, testRunId: id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!locked || !isActiveGithubBuildStatus(locked.status)) {
          throw new ConflictException('No GitHub build is active for this test run');
        }
        if (locked.status === 'stopping') return;
        locked.status = 'stopping';
        await em.save(locked);
        sendCancel = true;
        if (lockedRun.currentExecutionId === locked.id) {
          await em.update(TestRun, id, { status: 'stopping' });
        }
      });
    }

    if (!sendCancel) {
      return this.githubBuilds.syncGithubBuild(id, actor);
    }

    try {
      await this.githubService.cancelWorkflowRun(
        active.githubRepoOwner,
        active.githubRepoName,
        githubToken,
        active.githubRunId,
      );
    } catch (error) {
      if (previousStatus !== 'stopping') {
        const run = await this.runRepo.findOne({ where: { id } });
        if (run) {
          await this.githubBuilds.restoreExecutionAfterGithubRejection(run, active, previousStatus, previousFinishedAt);
        } else {
          active.status = previousStatus;
          active.finishedAt = previousFinishedAt;
          await this.executionRepo.save(active);
        }
      }
      throw error;
    }

    const before = await this.reader.findOne(id);
    const updated = await this.githubBuilds.syncGithubBuild(id, actor);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'github_stop',
      before: snapshotTestRun(before),
      after: snapshotTestRun(updated),
      changes: computeDiff(snapshotTestRun(before), snapshotTestRun(updated)),
      executionIndex: active.executionIndex,
      githubRunId: active.githubRunId,
    });
    return updated;
  }

  async ingestGithubJunitFile(
    dto: IngestTestRunResultsDto,
    file: Express.Multer.File,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    if (this.parsers.isZipIngestFile(file)) {
      const digest = dto.sourceDigest ?? createHash('sha256').update(file.buffer).digest('hex');
      if (dto.sourceDigest && dto.sourceDigest !== digest) throw new BadRequestException('Report digest mismatch');
      dto = { ...dto, sourceDigest: digest };
      if (dto.executionId && dto.githubRunAttempt) {
        const rawKey = this.parsers.buildRawIngestArtifactKey(dto.runId, dto.executionId, dto.githubRunAttempt, digest);
        await this.storage.upload(file.buffer, rawKey, 'application/zip');
        dto = { ...dto, qaReportsArtifact: rawKey };
      }
      return this.ingest.completeGithubZipIngest(dto, await this.parsers.parseReportsZip(file.buffer), idempotencyKeyHeader, file.buffer);
    }
    return this.parsers.ingestJunitXmlFile(
      dto,
      file,
      (nextDto, nextIdempotencyKey) => this.ingestGithubResults(nextDto, nextIdempotencyKey),
      'GitHub ingest file must be a JUnit XML report or a reports zip',
      idempotencyKeyHeader,
    );
  }

  async ingestGithubQaArtifact(
    dto: IngestTestRunResultsDto,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    return this.ingest.ingestQaArtifact(dto, idempotencyKeyHeader);
  }

  async ingestGithubResults(
    dto: IngestTestRunResultsDto,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    const finalized = await this.ingest.finalizeGithubResults(dto, idempotencyKeyHeader);
    if (finalized.prepared.existingRun) {
      return finalized.run;
    }
    await this.ingest.persistIngestRecord(finalized.prepared, finalized.run.id);
    if (finalized.prepared.execution) {
      void this.testRunReports?.markUnavailable(
        finalized.prepared.execution.id,
        'This build has no Allure results.',
      );
    }
    await this.ingest.dispatchIngestNotification(finalized);
    return this.reader.findOne(finalized.run.id);
  }

  async updateItem(
    id: number,
    dto: UpdateTestRunItemDto,
    actor: AuditActor = { id: null, sub: null },
    auth: ItemUpdateAuthContext = JWT_ITEM_UPDATE_CONTEXT,
  ): Promise<TestRunItem> {
    const item = await this.reader.withLiveCatalogItems(() => this.itemRepo.findOne({
      where: { id },
      relations: ['artifacts'],
    }), 0);
    if (!item) throw new NotFoundException(`Test run item #${id} not found`);

    const result = await this.manualState.applyItemUpdate(item, dto, actor, auth);
    return result.item;
  }

  async updateItemInRun(
    testRunId: number,
    itemId: number,
    dto: UpdateTestRunItemDto,
    actor: AuditActor = { id: null, sub: null },
    auth: ItemUpdateAuthContext = JWT_ITEM_UPDATE_CONTEXT,
  ): Promise<TestRunItemUpdateResult> {
    const item = await this.reader.withLiveCatalogItems(() => this.itemRepo.findOne({
      where: { id: itemId, testRunId },
      relations: ['artifacts'],
    }), 0);
    if (!item) {
      throw new NotFoundException(`Test run item #${itemId} not found for run #${testRunId}`);
    }

    return this.manualState.applyItemUpdate(item, dto, actor, auth);
  }

  async updateItemByTcRefId(
    testRunId: number,
    executionId: number,
    tcRefId: string,
    dto: UpdateTestRunItemDto,
    actor: AuditActor = { id: null, sub: null },
    auth: ItemUpdateAuthContext = JWT_ITEM_UPDATE_CONTEXT,
  ): Promise<TestRunItemUpdateResult> {
    const item = await this.manualState.resolveExecutableItemByTcRefId(testRunId, executionId, tcRefId);
    return this.manualState.applyItemUpdate(item, dto, actor, auth);
  }

  async addItems(
    testRunId: number,
    testCaseIds: number[],
    actor: AuditActor = { id: null, sub: null },
    executionId?: number,
  ): Promise<TestRunItem[]> {
    if (!testCaseIds || testCaseIds.length === 0) {
      throw new BadRequestException('At least one test case must be provided');
    }
    const run = await this.reader.findOne(testRunId, executionId);
    const execution = run.currentExecution ?? null;
    if (run.executionMode === 'automated') {
      throw new BadRequestException('Automated test-case membership is configured for the next execution and cannot modify execution history');
    }
    
    // Check if test cases exist and belong to the same project
    const testCases = await this.catalog.snapshots(testCaseIds);
    const validIds = new Set(testCases.map((tc) => tc.id));
    const invalid = testCaseIds.filter((id) => !validIds.has(id));
    if (invalid.length) {
      throw new NotFoundException(`Test cases not found: ${invalid.join(', ')}`);
    }
    const wrongProject = testCases.filter((tc) => tc.projectId !== run.projectId);
    if (wrongProject.length) {
      throw new BadRequestException('All test cases must belong to the same project as the test run');
    }

    // Check for existing items to avoid duplicates
    const existingItems = run.items.map((item) => item.testCaseId);
    const existingSet = new Set(existingItems);
    const newTestCases = testCases.filter((tc) => !existingSet.has(tc.id));

    if (newTestCases.length === 0) {
      return run.items; // All test cases are already in the run
    }

    this.planning.assertTestCasesRunnable(newTestCases);

    if (!execution) throw new BadRequestException('Test run has no execution to receive items');

    const savedItems = await this.dataSource.transaction(async (em) => {
      const snapshots = await em.save(newTestCases.map((tc) => em.create(TestRunSnapshot, {
        testRunId: run.id,
        testRunExecutionId: execution.id,
        testCaseId: tc.id,
        snapshotRefId: normalizeSourceRefId(tc.refId),
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotBackground: getSnapshotBackground(tc),
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      })));
      const snapshotsByCaseId = new Map(
        snapshots.filter((snapshot) => snapshot.testCaseId != null).map((snapshot) => [snapshot.testCaseId!, snapshot]),
      );
      return this.planning.saveExpandedItems(
        newTestCases,
        snapshotsByCaseId,
        (data) => em.create(TestRunItem, data as Partial<TestRunItem>),
        (data) => em.save(data),
        (data) => em.save(data),
        run.id,
        execution.id,
      );
    });

    const executionItems = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
    await this.manualState.reconcileManualExecutionState(run, execution, executionItems);
    
    // Log audit
    const addedIds = newTestCases.map(tc => tc.id);
    this.auditLog?.log('TestRun', run.id, run.projectId, 'updated', actor, { 
      action: 'add_items',
      addedTestCaseIds: addedIds,
    });

    const refreshedItemIds = savedItems.map((i) => i.id);
    const refreshedItems = await this.reader.withLiveCatalogItems(() => this.itemRepo.find({
      where: { id: In(refreshedItemIds) },
      relations: ['artifacts'],
    }), 2);

    return refreshedItems;
  }

  async removeItem(itemId: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'artifacts'],
    });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    if (item.testRun.executionMode === 'automated') {
      throw new BadRequestException('Automated execution history cannot be changed; edit the next-execution configuration instead');
    }
    const isOutlineParent = item.parentOutlineId == null
      && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
    if (isOutlineParent || item.parentOutlineId != null) {
      throw new BadRequestException(
        'Scenario Outline parents and rows cannot be removed individually from a manual execution',
      );
    }

    const { testRunId, testCaseId } = item;
    const projectId = item.testRun.projectId;

    const executionId = item.testRunExecutionId;
    for (const artifact of item.artifacts) {
      await this.storage.delete(artifact.storedName);
    }
    await this.itemRepo.remove(item);
    if (executionId) {
      const execution = await this.executionRepo.findOne({ where: { id: executionId } });
      if (execution) {
        const remainingItems = await this.itemRepo.find({ where: { testRunExecutionId: executionId } });
        await this.manualState.reconcileManualExecutionState(item.testRun, execution, remainingItems);
      }
    }

    this.auditLog?.log('TestRun', testRunId, projectId, 'updated', actor, { 
      action: 'remove_item',
      removedTestCaseId: testCaseId,
    });
  }

}
