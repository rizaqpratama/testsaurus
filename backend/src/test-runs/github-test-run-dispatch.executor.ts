import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { GithubTestRunDispatchExecutionResult } from '@testsaurus/shared';
import { TaskExecutor, type ExecutionContext } from '../scheduler/task-executor.interface';
import { parseGithubTestRunDispatchPayload } from '@testsaurus/shared';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRun } from './test-run.entity';
import { TestRunsService } from './test-runs.service';
import { UsersService } from '../users/users.service';

const IN_FLIGHT_STATUSES = ['pending', 'running', 'ingesting', 'stopping'] as const;

@Injectable()
export class GithubTestRunDispatchExecutor implements TaskExecutor {
  readonly type = 'github-test-run-dispatch';
  private readonly logger = new Logger(GithubTestRunDispatchExecutor.name);

  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly testRunsService: TestRunsService,
    private readonly usersService: UsersService,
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
        status: In([...IN_FLIGHT_STATUSES]),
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
    let updated: Awaited<ReturnType<TestRunsService['dispatchToGithub']>>;
    try {
      updated = await this.testRunsService.dispatchToGithub(testRunId, actor, { trigger: 'scheduled' });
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
