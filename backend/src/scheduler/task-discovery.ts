import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { TaskRegistry } from './task-registry';
import { TaskExecutor } from './task-executor.interface';

@Injectable()
export class TaskDiscovery implements OnModuleInit {
  private readonly logger = new Logger(TaskDiscovery.name);

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly registry: TaskRegistry,
  ) {}

  onModuleInit(): void {
    const providers = this.discovery.getProviders();
    let count = 0;
    for (const wrapper of providers) {
      const instance = wrapper.instance;
      if (
        instance &&
        typeof instance.execute === 'function' &&
        typeof instance.type === 'string'
      ) {
        this.registry.register(instance as TaskExecutor);
        count++;
      }
    }
    this.logger.log(`Discovered and registered ${count} task executor(s)`);
  }
}
