import { Injectable, Logger } from '@nestjs/common';
import { TaskExecutor } from '../public/task-executor.interface';

@Injectable()
export class TaskRegistry {
  private readonly executors = new Map<string, TaskExecutor>();
  private readonly logger = new Logger(TaskRegistry.name);

  register(executor: TaskExecutor): void {
    if (this.executors.has(executor.type)) {
      this.logger.warn(`Executor for type "${executor.type}" is already registered. Overwriting.`);
    }
    this.executors.set(executor.type, executor);
    this.logger.log(`Registered task executor: ${executor.type}`);
  }

  get(type: string): TaskExecutor | undefined {
    return this.executors.get(type);
  }

  getTypes(): string[] {
    return Array.from(this.executors.keys());
  }
}
