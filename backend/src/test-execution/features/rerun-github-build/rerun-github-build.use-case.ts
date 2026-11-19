import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isActiveGithubBuildStatus } from '@testsaurus/shared';
import { DataSource, Repository } from 'typeorm';
import { IdentityAuditFacade, } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { GithubWorkflowClient } from '../../domain/github-workflow.client';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRun } from '../../domain/test-run.entity';
import { snapshotTestRun } from '../../domain/test-run-support';
import { TestRunReader } from '../../domain/test-run-reader';
import { ManualExecutionState } from '../../domain/manual-execution-state';
import { ExecutionPlanning } from '../../domain/execution-planning';
import { GithubBuilds } from '../../domain/github-builds';
import { GithubDispatchPlanner } from '../../domain/github-dispatch-planner';

@Injectable()
export class RerunGithubBuildUseCase {
  constructor(
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly githubService: GithubWorkflowClient,
    private readonly dataSource: DataSource,
    private readonly reader: TestRunReader,
    private readonly manualState: ManualExecutionState,
    private readonly planning: ExecutionPlanning,
    private readonly githubBuilds: GithubBuilds,
    private readonly dispatchPlanner: GithubDispatchPlanner,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  /** Retry only current failures via GitHub's native failed-jobs rerun API. */
  async execute(input: { id: number; actor?: AuditActor; executionId?: number }): Promise<TestRun> {
    const { id, actor = { id: null, sub: null }, executionId } = input;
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
}
