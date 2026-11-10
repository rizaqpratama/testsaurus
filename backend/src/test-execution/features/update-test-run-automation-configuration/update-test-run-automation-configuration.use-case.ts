import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { TestRunAutomationConfiguration, type ExecutionLayout } from '@testsaurus/shared';
import { DataSource, Repository } from 'typeorm';
import { IdentityAuditFacade, } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { UpdateTestRunAutomationConfigurationDto } from './update-test-run-automation-configuration.dto';
import { TestRunAutomationConfig } from '../../domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../../domain/test-run-configured-test-case.entity';
import { TestRun } from '../../domain/test-run.entity';
import { ExecutionPlanning } from '../../domain/execution-planning';

@Injectable()
export class UpdateTestRunAutomationConfigurationUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    private readonly catalog: ExecutionCatalogFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly dataSource: DataSource,
    private readonly planning: ExecutionPlanning,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { id: number; dto: UpdateTestRunAutomationConfigurationDto; actor?: AuditActor }): Promise<TestRunAutomationConfiguration> {
    const { id, dto, actor = { id: null, sub: null } } = input;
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
}
