import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Schedule } from './entities/schedule.entity';
import { ScheduleExecution } from './entities/schedule-execution.entity';
import { AutomationHealthCheckPartialFailureError } from '../automation-health-check/automation-health-check.errors';
import { TaskRegistry } from './task-registry';
import { ExecutionContext } from './task-executor.interface';

@Injectable()
export class ScheduleRunnerService {
  private readonly logger = new Logger(ScheduleRunnerService.name);

  constructor(
    @InjectRepository(Schedule) private readonly scheduleRepo: Repository<Schedule>,
    @InjectRepository(ScheduleExecution) private readonly executionRepo: Repository<ScheduleExecution>,
    private readonly taskRegistry: TaskRegistry,
  ) {}

  async run(schedule: Schedule): Promise<ScheduleExecution> {
    const execution = this.executionRepo.create({
      scheduleId: schedule.id,
      status: 'running',
      startedAt: new Date(),
    });
    await this.executionRepo.save(execution);

    const executor = this.taskRegistry.get(schedule.jobType);
    if (!executor) {
      const error = `No executor registered for job type: ${schedule.jobType}`;
      this.logger.error(`[${schedule.id}] ${error}`);
      await this.finish(execution, schedule, 'failed', error);
      return execution;
    }

    const context: ExecutionContext = {
      scheduleId: schedule.id,
      executionId: execution.id,
      attempt: 1,
      logger: this.logger,
    };

    try {
      this.logger.log(`[${schedule.id}] Running job type "${schedule.jobType}" (execution ${execution.id})`);
      const result = await executor.execute(schedule.payload ?? {}, context);
      const normalizedResult =
        result && typeof result === 'object' && !Array.isArray(result)
          ? (result as Record<string, unknown>)
          : null;
      await this.finish(execution, schedule, 'completed', undefined, normalizedResult);
      this.logger.log(`[${schedule.id}] Job completed successfully`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const partialResult =
        error instanceof AutomationHealthCheckPartialFailureError
          ? (error.result as Record<string, unknown>)
          : null;
      this.logger.error(`[${schedule.id}] Job failed: ${message}`, error instanceof Error ? error.stack : undefined);
      await this.finish(execution, schedule, 'failed', message, partialResult);
    }

    return execution;
  }

  private async finish(
    execution: ScheduleExecution,
    schedule: Schedule,
    status: 'completed' | 'failed',
    errorMessage?: string,
    result?: Record<string, unknown> | null,
  ): Promise<void> {
    execution.status = status;
    execution.finishedAt = new Date();
    if (result !== undefined) {
      execution.result = result;
    }
    if (errorMessage) {
      execution.error = errorMessage;
    }
    await this.executionRepo.save(execution);

    const updates: Partial<Schedule> = {
      lastRunAt: new Date(),
      executionCount: schedule.executionCount + 1,
    };

    if (status === 'failed') {
      updates.lastErrorAt = new Date();
      updates.lastErrorMessage = errorMessage ?? 'Unknown error';
    }

    await this.scheduleRepo.update(schedule.id, updates);
  }
}
