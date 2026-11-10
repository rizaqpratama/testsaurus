import { Logger } from '@nestjs/common';

export interface ExecutionContext {
  scheduleId: string;
  executionId: string;
  attempt: number;
  logger: Logger;
}

export interface TaskExecutor {
  readonly type: string;
  execute(payload: unknown, context: ExecutionContext): Promise<unknown>;
}
