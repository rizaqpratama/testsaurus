import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { TestRunArchivalExecutionResult } from '@testsaurus/shared';
import { TaskExecutor, type ExecutionContext } from '../scheduler/task-executor.interface';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { TestRunsService } from '../test-runs/test-runs.service';
import { TestRunArchivalPolicyEntity } from '../test-execution/domain/test-run-archival-policy.entity';

const DELETE_BATCH_SIZE = 100;

@Injectable()
export class TestRunArchivalExecutor implements TaskExecutor {
  readonly type = 'test-run-archival';
  private readonly logger = new Logger(TestRunArchivalExecutor.name);

  constructor(
    @InjectRepository(TestRunArchivalPolicyEntity)
    private readonly policyRepo: Repository<TestRunArchivalPolicyEntity>,
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    private readonly testRunsService: TestRunsService,
  ) {}

  async execute(payload: unknown, context: ExecutionContext): Promise<TestRunArchivalExecutionResult> {
    const { policyId, projectId } = payload as { policyId?: string; projectId?: number };
    if (!policyId || typeof policyId !== 'string') {
      throw new Error('Test run archival payload must include a policyId');
    }
    if (!projectId || typeof projectId !== 'number') {
      throw new Error('Test run archival payload must include a numeric projectId');
    }

    const policy = await this.policyRepo.findOne({ where: { id: policyId, projectId } });
    if (!policy) {
      throw new Error(`Test run archival policy ${policyId} not found for project ${projectId}`);
    }

    this.logger.log(`[${context.executionId}] Running archival policy ${policyId} for project ${projectId}`);

    let matchedCount = 0;
    let deletedCount = 0;
    let skippedCount = 0;

    while (true) {
      const runIds = await this.findMatchingRunIds(policy);
      if (runIds.length === 0) {
        break;
      }

      matchedCount += runIds.length;

      for (const runId of runIds) {
        try {
          await this.testRunsService.remove(runId);
          deletedCount += 1;
        } catch (error) {
          if (error instanceof NotFoundException) {
            skippedCount += 1;
            continue;
          }
          throw error;
        }
      }
    }

    return {
      matchedCount,
      deletedCount,
      skippedCount,
      policyId,
      projectId,
    };
  }

  private async findMatchingRunIds(policy: TestRunArchivalPolicyEntity): Promise<number[]> {
    const cutoff = new Date(Date.now() - policy.olderThanDays * 24 * 60 * 60 * 1000);
    const qb = this.runRepo
      .createQueryBuilder('run')
      .select('run.id', 'run_id')
      .where('run.projectId = :projectId', { projectId: policy.projectId })
      .andWhere('run.createdAt < :cutoff', { cutoff });

    if (policy.statusMode && policy.statuses.length > 0) {
      if (policy.statusMode === 'in') {
        qb.andWhere('run.status IN (:...statuses)', { statuses: policy.statuses });
      } else {
        qb.andWhere('run.status NOT IN (:...statuses)', { statuses: policy.statuses });
      }
    }

    if (policy.nameMode && policy.namePattern) {
      if (policy.nameMode === 'matches') {
        qb.andWhere('run.name ~* :namePattern', { namePattern: policy.namePattern });
      } else {
        qb.andWhere('NOT (run.name ~* :namePattern)', { namePattern: policy.namePattern });
      }
    }

    if (policy.executionMode) {
      qb.andWhere('run.executionMode = :executionMode', { executionMode: policy.executionMode });
    }

    const rows = await qb.orderBy('run.id', 'ASC').limit(DELETE_BATCH_SIZE).getRawMany<{ run_id: number }>();
    return rows.map((row) => Number(row.run_id)).filter((value) => Number.isFinite(value));
  }
}
