import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  TestRunAutomationConfiguration,
  finalizeExecutionLayoutForSave,
  readPlanAutomationMode,
  validateExecutionLayoutAgainstSelection,
  type ExecutionLayout,
} from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { ExecutionCatalogFacade } from '../../test-management/public/execution-catalog.facade';
import { ExecutionTestDefinition } from '../../test-management/public/execution-catalog.types';
import {
  ScenarioOutlineExpansionError,
  expandScenarioOutline,
  extractRawContent,
  validateTestCaseGherkinContent,
} from '../../test-management/public/gherkin';
import { TestRunAutomationConfig } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunItem } from './test-run-item.entity';
import { buildTestRunItemBlueprint } from './test-run-item.factory';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRun } from './test-run.entity';
import { TestRunReader } from './test-run-reader';
import { TrashScope } from './trash-scope';

@Injectable()
export class ExecutionPlanning {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunAutomationConfig)
    private readonly automationConfigRepo: Repository<TestRunAutomationConfig>,
    @InjectRepository(TestRunConfiguredTestCase)
    private readonly configuredTestCaseRepo: Repository<TestRunConfiguredTestCase>,
    private readonly catalog: ExecutionCatalogFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly reader: TestRunReader,
    private readonly trashScope: TrashScope,
  ) {}

  assertTestCasesRunnable(testCases: ExecutionTestDefinition[]): void {
    let invalidCount = 0;
    for (const testCase of testCases) {
      try {
        validateTestCaseGherkinContent(testCase.content ?? '');
      } catch (error) {
        if (error instanceof ScenarioOutlineExpansionError) {
          invalidCount += 1;
          continue;
        }
        throw error;
      }
    }
    if (invalidCount === 0) return;

    const caseLabel = invalidCount === 1 ? 'test case' : 'test cases';
    const verb = invalidCount === 1 ? 'has' : 'have';
    throw new BadRequestException(
      `Cannot create test run: ${invalidCount} selected ${caseLabel} ${verb} invalid Gherkin. Fix them in Review Anomaly → Invalid Gherkin, then try again.`,
    );
  }

  async saveExpandedItems(
    testCases: ExecutionTestDefinition[],
    snapshotsByCaseId: Map<number, TestRunSnapshot>,
    create: (data: any) => TestRunItem,
    saveOne: (data: TestRunItem) => Promise<TestRunItem>,
    saveMany: (data: TestRunItem[]) => Promise<TestRunItem[]>,
    testRunId: number,
    executionId: number,
    outlineSelections?: Map<number, Set<number>>,
  ): Promise<TestRunItem[]> {
    const definitions = testCases.some(testCase => /\bcall\s*\(/i.test(testCase.content ?? ''))
      ? await this.catalog.embeddedDefinitions(testCases[0].projectId)
      : [];
    const saved: TestRunItem[] = [];
    for (const testCase of testCases) {
      const snapshot = snapshotsByCaseId.get(testCase.id);
      if (!snapshot) throw new BadRequestException(`Snapshot was not created for test case #${testCase.id}`);
      const blueprint = buildTestRunItemBlueprint(testRunId, executionId, testCase, snapshot, Array.isArray(definitions) ? definitions : []);
      const parent = await saveOne(create(blueprint.parent));
      saved.push(parent);
      if (blueprint.children.length) {
        const selectedRows = outlineSelections?.get(testCase.id);
        const selectedChildren = selectedRows
          ? blueprint.children.filter((child) => selectedRows.has(child.outlineIdx as number))
          : blueprint.children;
        const children = selectedChildren.map((child) => create({ ...child, parentOutlineId: parent.id }));
        saved.push(...await saveMany(children));
      }
    }
    return saved;
  }

  validateOutlineSelections(
    testCases: ExecutionTestDefinition[],
    selections?: Array<{ testCaseId: number; rowIndexes: number[] }>,
  ): Map<number, Set<number>> | undefined {
    if (!selections) return undefined;
    const testCaseById = new Map(testCases.map((testCase) => [testCase.id, testCase]));
    const result = new Map<number, Set<number>>();
    for (const selection of selections) {
      if (result.has(selection.testCaseId)) {
        throw new BadRequestException(`Duplicate outline selection for test case #${selection.testCaseId}`);
      }
      const testCase = testCaseById.get(selection.testCaseId);
      if (!testCase) {
        throw new BadRequestException(`Outline selection test case #${selection.testCaseId} is not selected`);
      }
      let expanded;
      try {
        expanded = expandScenarioOutline(testCase.content ?? '');
      } catch (error) {
        if (error instanceof ScenarioOutlineExpansionError) {
          throw new BadRequestException(
            `Invalid Scenario Outline for test case #${selection.testCaseId}: ${error.message}`,
          );
        }
        throw error;
      }
      if (!expanded) {
        throw new BadRequestException(`Test case #${selection.testCaseId} is not a Scenario Outline`);
      }
      const indexes = new Set(selection.rowIndexes);
      if (indexes.size !== selection.rowIndexes.length) {
        throw new BadRequestException(`Duplicate Examples row index for test case #${selection.testCaseId}`);
      }
      const available = new Set(expanded.rows.map((row) => row.outlineIdx));
      const invalid = selection.rowIndexes.filter((index) => !available.has(index));
      if (invalid.length) {
        throw new BadRequestException(`Examples rows not found for test case #${selection.testCaseId}: ${invalid.join(', ')}`);
      }
      result.set(selection.testCaseId, indexes);
    }
    return result;
  }

  validateExecutionLayoutForSave(
    layout: ExecutionLayout,
    projectId: number,
    testCases: ExecutionTestDefinition[],
    testCaseIds: number[],
    outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
  ): ExecutionLayout {
    const outlineRowCountByCase: Record<number, number> = {};
    for (const testCase of testCases) {
      const expanded = expandScenarioOutline(testCase.content ?? '');
      if (expanded?.rows.length) outlineRowCountByCase[testCase.id] = expanded.rows.length;
    }
    const issues = validateExecutionLayoutAgainstSelection({
      layout,
      testCaseIds,
      outlineSelections,
      outlineRowCountByCase,
    });
    if (issues.length) {
      throw new BadRequestException(issues.map((issue) => issue.message).join(' '));
    }
    return finalizeExecutionLayoutForSave(
      layout,
      String(projectId),
      readPlanAutomationMode(layout.planEnv),
    );
  }

  assertDraftExecution(execution: TestRunExecution): void {
    if (!this.isUntriggeredExecution(execution)) {
      throw new ConflictException('Execution membership is frozen after dispatch');
    }
  }

  /**
   * True for an execution that exists but has never been dispatched — the empty
   * build every run is born with. Triggering GitHub on one of these must fill it
   * in rather than open a second build, or a brand-new run would jump to #2 with
   * #1 left permanently blank.
   */
  isUntriggeredExecution(execution: TestRunExecution): boolean {
    return (
      (execution.status === 'created' || execution.status === 'not_started') &&
      !execution.startedAt &&
      !execution.githubRunId
    );
  }

  private async getAutomationConfigurationFromSnapshot(id: number): Promise<TestRunAutomationConfiguration> {
    const run = await this.runRepo.findOne({ where: { id } });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('Automation configuration is only available for automated test runs');
    }
    if (!run.testSuiteId) {
      throw new BadRequestException('Automated test run has no test suite');
    }

    const [config, suite, workflows, configuredCases] = await Promise.all([
      this.automationConfigRepo.findOne({ where: { testRunId: id } }),
      this.catalog.suite({ id: run.testSuiteId, projectId: run.projectId }),
      this.catalog.suiteWorkflows(run.testSuiteId),
      this.configuredTestCaseRepo.find({ where: { testRunId: id }, order: { testCaseId: 'ASC' } }),
    ]);
    if (!config) throw new NotFoundException(`Automation configuration for test run #${id} not found`);
    if (!suite) throw new NotFoundException(`Test suite #${run.testSuiteId} not found`);
    const configuredTestCases = configuredCases.length
      ? await this.catalog.runnableDefinitions(configuredCases.map((item) => item.testCaseId))
      : [];

    return {
      testRunId: id,
      version: config.version,
      name: run.name,
      description: run.description ?? null,
      testSuiteId: suite.id,
      testSuiteName: suite.name,
      testSuiteWorkflowId: config.testSuiteWorkflowId,
      workflow: config.testSuiteWorkflowId == null ? null
        : await this.catalog.workflow(config.testSuiteWorkflowId, undefined, this.transactions.current()),
      availableWorkflows: workflows,
      executionLayout: config.executionLayout ?? null,
      branch: config.branch,
      commit: config.commit ?? null,
      testCaseIds: configuredCases.map((item) => item.testCaseId),
      testCaseFolderIds: Object.fromEntries(configuredTestCases.map((testCase) => [testCase.id, testCase.folderId ?? null])),
      testCaseCount: configuredCases.length,
      scopeRemovals: await this.trashScope.scopeRemovalsForRun(id),
      emptyJobs: (config.executionLayout?.jobs ?? [])
        .filter((job) => job.assignments.length === 0)
        .map((job) => ({ id: job.id ?? null, name: job.name })),
      outlineSelections: config.outlineSelections ?? [],
      executableScenarioCount: configuredTestCases.reduce((count, testCase) => {
        const selected = (config.outlineSelections ?? []).find((selection) => selection.testCaseId === testCase.id);
        if (selected) return count + selected.rowIndexes.length;
        return count + (expandScenarioOutline(testCase.content ?? '')?.rows.length ?? 1);
      }, 0),
      updatedAt: config.updatedAt,
    };
  }

  async getAutomationConfiguration(id: number): Promise<TestRunAutomationConfiguration> {
    return this.reader.readCatalogSnapshot(() => this.getAutomationConfigurationFromSnapshot(id));
  }

  isExecutableFailure(item: TestRunItem): boolean {
    if (!item.tcRefId) return false;
    if (item.executionStatus !== 'failed' && item.executionStatus !== 'error') return false;
    if (item.parentOutlineId != null) return true;
    return !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
  }
}
