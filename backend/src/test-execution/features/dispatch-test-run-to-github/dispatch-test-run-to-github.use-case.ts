import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { TestRunExecutionTrigger, isActiveGithubBuildStatus } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { IdentityAuditFacade, } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { GithubWorkflowClient } from '../../domain/github-workflow.client';
import { extractRawContent } from '../../../test-management/public/gherkin';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { TestRun } from '../../domain/test-run.entity';
import { GithubDispatchContext, snapshotTestRun } from '../../domain/test-run-support';
import { TestRunReader } from '../../domain/test-run-reader';
import { ExecutionPlanning } from '../../domain/execution-planning';
import { GithubBuilds } from '../../domain/github-builds';
import { GithubDispatchPlanner } from '../../domain/github-dispatch-planner';
import { AutomatedIngest } from '../../domain/automated-ingest';
import { ExecutionStarter } from '../../domain/execution-starter';

@Injectable()
export class DispatchTestRunToGithubUseCase {
  constructor(
    private readonly githubService: GithubWorkflowClient,
    private readonly dataSource: DataSource,
    private readonly reader: TestRunReader,
    private readonly planning: ExecutionPlanning,
    private readonly githubBuilds: GithubBuilds,
    private readonly dispatchPlanner: GithubDispatchPlanner,
    private readonly ingest: AutomatedIngest,
    private readonly starter: ExecutionStarter,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  /**
   * Dispatches the workflow as a NEW execution of the SAME run: previous builds
   * are retained as history instead of being overwritten in place.
   */
  async execute(input: { id: number; actor?: AuditActor; opts?: { trigger?: TestRunExecutionTrigger } }): Promise<TestRun> {
    const { id, actor = { id: null, sub: null }, opts } = input;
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
      run = await this.starter.startNewExecution(id, actor, { trigger, automationContext: ctx });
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
}
