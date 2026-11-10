import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { TaskRegistry } from './task-registry';
import { TaskExecutor } from '../public/task-executor.interface';
import { SCHEDULE_PAYLOAD_POLICY, SchedulePayloadPolicy } from '../public/schedule-payload-policy';
import { SchedulePayloadPolicyRegistry } from './schedule-payload-policy.registry';

@Injectable()
export class TaskDiscovery implements OnModuleInit {
  private readonly logger = new Logger(TaskDiscovery.name);

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly registry: TaskRegistry,
    private readonly payloadPolicies: SchedulePayloadPolicyRegistry,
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
      if (instance?.[SCHEDULE_PAYLOAD_POLICY] === true) {
        this.payloadPolicies.register(instance as SchedulePayloadPolicy);
      }
    }
    this.logger.log(`Discovered and registered ${count} task executor(s)`);
  }
}
