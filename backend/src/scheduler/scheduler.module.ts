import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule as NestScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { DiscoveryModule } from '@nestjs/core';
import { SchedulerService } from './scheduler.service';
import { ScheduleRunnerService } from './schedule-runner.service';
import { SchedulerController } from './scheduler.controller';
import { TaskRegistry } from './task-registry';
import { TaskDiscovery } from './task-discovery';
import { Schedule } from './entities/schedule.entity';
import { ScheduleExecution } from './entities/schedule-execution.entity';

@Module({
  imports: [
    NestScheduleModule.forRoot(),
    TypeOrmModule.forFeature([Schedule, ScheduleExecution]),
    DiscoveryModule,
  ],
  controllers: [SchedulerController],
  providers: [SchedulerService, ScheduleRunnerService, TaskRegistry, TaskDiscovery],
  exports: [SchedulerService, TaskRegistry],
})
export class SchedulerModule implements OnModuleInit {
  constructor(private readonly schedulerService: SchedulerService) {}

  async onModuleInit(): Promise<void> {
    await this.schedulerService.syncAll();
  }
}
