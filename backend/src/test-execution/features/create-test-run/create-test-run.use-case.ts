import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DEFAULT_GITHUB_BRANCH, type ExecutionLayout } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { CreateTestRunDto } from './create-test-run.dto';
import { TestRunAutomationConfig } from '../../domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../../domain/test-run-configured-test-case.entity';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { normalizeSourceRefId } from '../../domain/test-run-reference';
import { TestRunSnapshot } from '../../domain/test-run-snapshot.entity';
import { TestRun } from '../../domain/test-run.entity';
import { snapshotTestRun, getSnapshotBackground } from '../../domain/test-run-support';
import { TestRunReader } from '../../domain/test-run-reader';
import { ExecutionPlanning } from '../../domain/execution-planning';

@Injectable()
export class CreateTestRunUseCase {
  constructor(
    private readonly catalog: ExecutionCatalogFacade,
    private readonly dataSource: DataSource,
    private readonly reader: TestRunReader,
    private readonly planning: ExecutionPlanning,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { projectId: number; dto: CreateTestRunDto; actor?: AuditActor }): Promise<TestRun> {
    const { projectId, dto, actor = { id: null, sub: null } } = input;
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
}
