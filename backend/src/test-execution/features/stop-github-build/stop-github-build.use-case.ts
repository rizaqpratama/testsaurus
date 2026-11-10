import {
  BadRequestException,
  ConflictException,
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
import { IdentityFacade } from '../../../identity/public/identity.facade';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRun } from '../../domain/test-run.entity';
import { snapshotTestRun } from '../../domain/test-run-support';
import { TestRunReader } from '../../domain/test-run-reader';
import { GithubBuilds } from '../../domain/github-builds';

@Injectable()
export class StopGithubBuildUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly githubService: GithubWorkflowClient,
    private readonly dataSource: DataSource,
    private readonly reader: TestRunReader,
    private readonly githubBuilds: GithubBuilds,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
    @Optional() private readonly usersService?: IdentityFacade,
  ) {}

  /** Asks GitHub to cancel the active linked workflow run and holds the build slot until it confirms. */
  async execute(input: { id: number; actor?: AuditActor }): Promise<TestRun> {
    const { id, actor = { id: null, sub: null } } = input;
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
}
