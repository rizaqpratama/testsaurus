import { Module, OnModuleInit } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { ScheduleModule as NestScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleExecution } from './entities/schedule-execution.entity';
import { Schedule } from './entities/schedule.entity';
import { ScheduleRunnerService } from './schedule-runner.service';
import { SchedulerService } from './scheduler.service';
import { TaskDiscovery } from './task-discovery';
import { TaskRegistry } from './task-registry';
import { SchedulePayloadPolicyRegistry } from './schedule-payload-policy.registry';

@Module({
  imports: [
    NestScheduleModule.forRoot(),
    TypeOrmModule.forFeature([Schedule, ScheduleExecution]),
    DiscoveryModule,
  ],
  providers: [SchedulerService, ScheduleRunnerService, TaskRegistry, TaskDiscovery, SchedulePayloadPolicyRegistry],
  exports: [SchedulerService, TaskRegistry],
})
export class SchedulerModule implements OnModuleInit {
  constructor(private readonly schedulerService: SchedulerService) {}

  async onModuleInit(): Promise<void> {
    await this.schedulerService.syncAll();
  }
}
