import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ACTIVE_GITHUB_BUILD_STATUSES, parseGithubTestRunDispatchPayload, type GithubTestRunDispatchExecutionResult } from '@testsaurus/shared';
import { TaskExecutor, type ExecutionContext } from '../../../platform/public/task-executor.interface';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRun } from '../../domain/test-run.entity';
import { DispatchTestRunToGithubUseCase } from './dispatch-test-run-to-github.use-case';
import { IdentityFacade } from '../../../identity/public/identity.facade';

@Injectable()
export class GithubTestRunDispatchExecutor implements TaskExecutor {
  readonly type = 'github-test-run-dispatch';
  private readonly logger = new Logger(GithubTestRunDispatchExecutor.name);

  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly dispatch: DispatchTestRunToGithubUseCase,
    private readonly usersService: IdentityFacade,
  ) {}

  async execute(payload: unknown, context: ExecutionContext): Promise<GithubTestRunDispatchExecutionResult> {
    const { projectId, testRunId, actorUserId } = parseGithubTestRunDispatchPayload(payload);

    const run = await this.runRepo.findOne({ where: { id: testRunId, projectId } });
    if (!run) {
      throw new Error(`Automated test run #${testRunId} not found for project ${projectId}`);
    }
    if (run.executionMode !== 'automated') {
      throw new Error(`Test run #${testRunId} is not automated`);
    }

    const inFlightCount = await this.executionRepo.count({
      where: {
        testRunId,
        status: In([...ACTIVE_GITHUB_BUILD_STATUSES]),
      },
    });
    if (inFlightCount > 0) {
      this.logger.log(
        `[${context.executionId}] Skipping scheduled dispatch for test run #${testRunId} — build already in flight`,
      );
      return {
        skipped: true,
        reason: 'overlapping_in_flight',
        testRunId,
        projectId,
      };
    }

    const actor = await this.usersService.findActorById(actorUserId);
    if (!actor) {
      throw new Error(`Schedule owner user #${actorUserId} not found`);
    }

    this.logger.log(
      `[${context.executionId}] Dispatching GitHub CI for test run #${testRunId} as user #${actorUserId}`,
    );
    let updated: Awaited<ReturnType<DispatchTestRunToGithubUseCase['execute']>>;
    try {
      updated = await this.dispatch.execute({ id: testRunId, actor, opts: { trigger: 'scheduled' } });
    } catch (error) {
      if (error instanceof ConflictException) {
        this.logger.log(
          `[${context.executionId}] Skipping scheduled dispatch for test run #${testRunId} — build already in flight`,
        );
        return {
          skipped: true,
          reason: 'overlapping_in_flight',
          testRunId,
          projectId,
        };
      }
      throw error;
    }
    const executionIndex = updated.currentExecution?.executionIndex;

    return {
      skipped: false,
      reason: 'dispatched',
      testRunId,
      projectId,
      executionIndex,
    };
  }
}
