import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DEFAULT_GITHUB_BRANCH,
  applyCompiledRefsToDocument,
  compileLayoutRefsForJob,
  executionLayoutToJobPlanDocument,
  finalizeExecutionLayoutForSave,
  readPlanAutomationMode,
  resolveJobPlanBranch,
  type ExecutionLayout,
  type PlanDispatchExecutableRef,
  type PlanDispatchOutlineSource,
} from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { } from '../../identity/public/identity-audit.facade';
import { AuditActor } from '../../identity/public/audit-record';
import { IdentityFacade } from '../../identity/public/identity.facade';
import { ExecutionCatalogFacade } from '../../test-management/public/execution-catalog.facade';
import type { ExecutionTestDefinition } from '../../test-management/public/execution-catalog.types';
import { expandScenarioOutline, extractRawContent } from '../../test-management/public/gherkin';
import { serializeJobPlanDispatchYaml } from '../../test-management/public/job-plan-format';
import { TestRunAutomationConfig } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRun } from './test-run.entity';
import { GithubDispatchContext, getSnapshotBackground } from './test-run-support';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { buildTestRunItemBlueprint } from './test-run-item.factory';
import { normalizeSourceRefId } from './test-run-reference';
import { GithubBuilds } from './github-builds';

@Injectable()
export class GithubDispatchPlanner {
  private readonly logger = new Logger(GithubDispatchPlanner.name);

  constructor(
    @InjectRepository(TestRunAutomationConfig)
    private readonly automationConfigRepo: Repository<TestRunAutomationConfig>,
    @InjectRepository(TestRunConfiguredTestCase)
    private readonly configuredTestCaseRepo: Repository<TestRunConfiguredTestCase>,
    private readonly catalog: ExecutionCatalogFacade,
    private readonly githubBuilds: GithubBuilds,
    @Optional() private readonly usersService?: IdentityFacade,
  ) {}

  /**
   * Resolves everything a workflow dispatch needs (credentials, repo, workflow,
   * branch) and fails with an actionable message on the first missing piece.
   */
  async resolveGithubDispatchContext(
    run: TestRun,
    actor: AuditActor,
    execution?: TestRunExecution,
  ): Promise<GithubDispatchContext> {
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('Only automated test runs can be dispatched to GitHub');
    }

    const suite = run.testSuiteId
      ? await this.catalog.suite({ id: run.testSuiteId, projectId: run.projectId })
      : null;
    if (!suite) throw new BadRequestException('Test suite is required to dispatch automated run');

    if (!actor.id) {
      throw new BadRequestException('Authenticated user is required to dispatch GitHub workflow');
    }
    const githubToken = await this.usersService.resolveGithubToken(actor.id);
    if (!githubToken) {
      throw new BadRequestException('GitHub Personal Access Token is not configured. Set it in Settings → Integrations.');
    }

    const project = await this.catalog.projectDispatchConfiguration(run.projectId);
    const repoOwner = project?.githubRepoOwner?.trim();
    if (!repoOwner) {
      throw new BadRequestException('Project GitHub owner is not configured. Set it in Project Settings → GitHub.');
    }

    const config = execution
      ? null
      : await this.automationConfigRepo.findOne({ where: { testRunId: run.id } });
    const automationConfig = config ?? await this.automationConfigRepo.findOne({
      where: { testRunId: run.id },
    });
    if (!execution && !config) {
      throw new BadRequestException('Automation configuration is missing for this test run');
    }

    const fallbackWorkflowId = execution?.testSuiteWorkflowId ?? config?.testSuiteWorkflowId ?? run.testSuiteWorkflowId;
    const selectedWorkflow = fallbackWorkflowId
      ? await this.catalog.workflow(fallbackWorkflowId, suite.id)
      : null;
    const repoName = (execution?.githubRepoName ?? selectedWorkflow?.githubRepoName)?.trim();
    if (!repoName) {
      throw new BadRequestException('Workflow GitHub repository is not configured');
    }

    const branch = (execution?.branch ?? config?.branch ?? selectedWorkflow?.defaultBranch ?? DEFAULT_GITHUB_BRANCH).trim();
    const workflowPath = this.githubBuilds.normalizeWorkflowPath(execution?.githubWorkflowFile ?? selectedWorkflow?.workflowFile ?? '');
    if (!workflowPath) {
      throw new BadRequestException('Suite workflow file is required before dispatch');
    }

    const configuredRows = execution
      ? []
      : await this.configuredTestCaseRepo.find({ where: { testRunId: run.id }, order: { testCaseId: 'ASC' } });
    const executableItems = execution
      ? run.items.filter((item) => item.parentOutlineId != null || !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps)))
      : [];
    const testCaseIds = execution
      ? [...new Set(executableItems.map((item) => item.testCaseId))]
      : configuredRows.map((item) => item.testCaseId);
    if (!testCaseIds.length) {
      throw new BadRequestException('At least one test case must be configured before dispatch');
    }
    const testCases = execution
      ? await this.catalog.runnableDefinitions(testCaseIds)
      : await this.catalog.snapshots(testCaseIds);
    const testCaseById = new Map(testCases.map((testCase) => [testCase.id, testCase]));
    const testCaseRefs = execution
      ? this.resolveSelectedDispatchRefs(run.items)
      : testCaseIds
          .map((testCaseId) => testCaseById.get(testCaseId)?.refId?.trim())
          .filter((ref): ref is string => Boolean(ref));
    if (execution) {
      const executableCount = executableItems.length;
      if (executableCount === 0) {
        throw new BadRequestException('At least one executable scenario row is required before dispatch');
      }
      if (executableItems.some((item) => !item.tcRefId)) {
        throw new BadRequestException('Every executable test-run item must have a canonical tcRefId before dispatch');
      }
    } else if (testCaseRefs.length !== testCaseIds.length) {
      throw new BadRequestException('Every configured test case must have a reference ID before dispatch');
    }

    let jobPlanKey: string | null = null;
    let jobPlanYaml: string | null = null;
    if (execution?.jobPlanYaml && execution.jobPlanKey) {
      jobPlanKey = execution.jobPlanKey;
      jobPlanYaml = execution.jobPlanYaml;
    } else if (automationConfig?.executionLayout) {
      jobPlanKey = automationConfig.executionLayout.planKey.trim();
      // Without an execution the dispatch is about to build one from the saved
      // settings, so compile against those cases. run.items belongs to the
      // current build and goes stale as soon as the settings are edited.
      const layoutItems = execution
        ? run.items
        : this.buildConfiguredDispatchItems(testCases, config?.outlineSelections ?? []);
      if (!layoutItems.length) {
        throw new BadRequestException(
          'Test run items are required to compile execution layout refs before dispatch.',
        );
      }
      jobPlanYaml = this.compileExecutionLayoutDispatchYaml(
        automationConfig.executionLayout,
        branch,
        run.projectId,
        layoutItems,
      );
    } else if (!execution) {
      throw new BadRequestException(
        'Execution layout is required before dispatch. Configure phases and job groups on this test run.',
      );
    }

    return {
      suiteId: suite.id,
      githubToken,
      repoOwner: execution?.githubRepoOwner?.trim() || repoOwner,
      repoName,
      branch,
      commit: execution ? execution.commit : config?.commit ?? null,
      workflowPath,
      workflowId: execution?.testSuiteWorkflowId ?? selectedWorkflow?.id ?? null,
      workflowName: execution?.workflowName ?? selectedWorkflow?.name ?? null,
      configurationVersion: execution?.configurationVersion ?? config?.version ?? null,
      testCaseIds,
      testCaseRefs,
      outlineSelections: execution ? [] : config?.outlineSelections ?? [],
      jobPlanKey,
      jobPlanYaml,
    };
  }

  /**
   * The items a build created from the saved settings would hold, without
   * persisting anything. Mirrors ExecutionPlanning.saveExpandedItems so layout
   * assignments compile against the same scenarios the new build will contain.
   */
  private buildConfiguredDispatchItems(
    testCases: ExecutionTestDefinition[],
    outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
  ): TestRunItem[] {
    const selectedRowsByCase = new Map(outlineSelections.map((s) => [s.testCaseId, new Set(s.rowIndexes)]));
    const items: TestRunItem[] = [];
    for (const testCase of testCases) {
      const snapshot = {
        id: 0,
        snapshotRefId: normalizeSourceRefId(testCase.refId),
        snapshotTitle: testCase.title,
        snapshotSteps: { rawContent: testCase.content ?? '' },
        snapshotBackground: getSnapshotBackground(testCase),
        snapshotTags: (testCase.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: testCase.folderId ?? null,
      } as unknown as TestRunSnapshot;
      const blueprint = buildTestRunItemBlueprint(0, 0, testCase, snapshot);
      items.push(blueprint.parent as TestRunItem);
      const selectedRows = selectedRowsByCase.get(testCase.id);
      for (const child of blueprint.children) {
        if (selectedRows && !selectedRows.has(child.outlineIdx as number)) continue;
        items.push({ ...child, parentOutlineId: testCase.id } as TestRunItem);
      }
    }
    return items;
  }

  private compileExecutionLayoutDispatchYaml(
    layout: ExecutionLayout,
    branch: string,
    projectId: number,
    items: TestRunItem[],
  ): string {
    // A job emptied by test case deletion compiles to an empty ref list, which the
    // CI side would read as "run everything". Drop such jobs instead, and refuse
    // to dispatch at all when nothing is left.
    const dispatchableJobs = layout.jobs.filter((job) => job.assignments.length > 0);
    const emptiedJobs = layout.jobs.filter((job) => job.assignments.length === 0).map((job) => job.name);
    if (!dispatchableJobs.length) {
      throw new BadRequestException(
        `No job has any test case assigned (${emptiedJobs.join(', ') || 'no jobs'}). Assign test cases to a job before dispatching.`,
      );
    }
    if (emptiedJobs.length) {
      this.logger.warn(`Dispatching without empty job(s): ${emptiedJobs.join(', ')}`);
    }
    const usedPhaseIds = new Set(dispatchableJobs.map((job) => job.phaseId));
    const finalized = finalizeExecutionLayoutForSave(
      {
        ...layout,
        jobs: dispatchableJobs,
        phases: layout.phases?.filter((phase) => usedPhaseIds.has(phase.id)),
      },
      String(projectId),
      readPlanAutomationMode(layout.planEnv),
    );
    const document = executionLayoutToJobPlanDocument(finalized, String(projectId), branch);
    document.env.push({ key: 'NV_QA_TESTSAURUS_PHASE_ORDER', value: JSON.stringify([...new Set(document.branches[0].jobs.map((job) => job.phase))]) });
    const branchEntry = resolveJobPlanBranch(document, branch);
    if (!branchEntry) return serializeJobPlanDispatchYaml(finalized.planKey, document);

    const executables = this.buildPlanDispatchExecutables(items);
    const outlineSources = this.buildPlanDispatchOutlineSources(items);
    const refsByJobName: Record<string, string> = {};
    for (const job of finalized.jobs) {
      const refs = compileLayoutRefsForJob(job.assignments, executables, outlineSources);
      if (!refs) {
        throw new BadRequestException(
          `Job "${job.name}" has assignments that match no scenario in this build, so it would run every test. Update the job's assignments, or start a new build if the run settings changed after this build was created.`,
        );
      }
      refsByJobName[job.name.trim()] = refs;
    }

    const compiled = applyCompiledRefsToDocument(document, branchEntry.branchName, refsByJobName);
    return serializeJobPlanDispatchYaml(finalized.planKey, compiled, { requireJobTags: false });
  }

  private snapshotTagIds(item: TestRunItem): number[] {
    if (!Array.isArray(item.snapshotTags)) return [];
    return (item.snapshotTags as { id?: unknown }[])
      .map((tag) => Number(tag.id))
      .filter((tagId) => Number.isInteger(tagId) && tagId > 0);
  }

  private buildPlanDispatchExecutables(items: TestRunItem[]): PlanDispatchExecutableRef[] {
    const tagIdsByCase = new Map<number, number[]>();
    for (const item of items) {
      if (!tagIdsByCase.has(item.testCaseId)) {
        tagIdsByCase.set(item.testCaseId, this.snapshotTagIds(item));
      }
    }
    return items
      .filter((item) =>
        item.parentOutlineId != null || !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps)),
      )
      .map((item) => ({
        testCaseId: item.testCaseId,
        tcRefId: item.tcRefId,
        tagIds: tagIdsByCase.get(item.testCaseId) ?? [],
      }));
  }

  private buildPlanDispatchOutlineSources(items: TestRunItem[]): PlanDispatchOutlineSource[] {
    const sources: PlanDispatchOutlineSource[] = [];
    for (const item of items) {
      if (item.parentOutlineId != null) continue;
      if (!/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps))) continue;
      sources.push({
        testCaseId: item.testCaseId,
        rowCount: this.sourceOutlineRows(item).rows.length,
      });
    }
    return sources;
  }

  private resolveSelectedDispatchRefs(items: TestRunItem[]): string[] {
    const executable = items.filter((item) =>
      item.parentOutlineId != null || !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps)),
    );
    const byCase = new Map<number, TestRunItem[]>();
    for (const item of executable) {
      const group = byCase.get(item.testCaseId) ?? [];
      group.push(item);
      byCase.set(item.testCaseId, group);
    }

    const refs: string[] = [];
    for (const group of byCase.values()) {
      const children = group.filter((item) => item.parentOutlineId != null && item.outlineIdx != null);
      if (!children.length) {
        const ref = group.find((item) => item.tcRefId)?.tcRefId;
        if (ref) refs.push(ref);
        continue;
      }

      refs.push(...children.map((item) => item.tcRefId).filter((ref): ref is string => Boolean(ref)));
    }
    return [...new Set(refs)];
  }

  private sourceOutlineRows(parent: TestRunItem): NonNullable<ReturnType<typeof expandScenarioOutline>> {
    const rawContent = extractRawContent(parent.snapshotSteps);
    const expanded = expandScenarioOutline(rawContent);
    if (!expanded) {
      throw new BadRequestException('The selected item is not a Scenario Outline parent');
    }
    return expanded;
  }
}
