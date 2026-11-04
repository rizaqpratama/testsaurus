import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityModule } from '../identity/identity.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { ProjectExecutionOverviewRegistry } from '../test-management/public/project-execution-overview.registry';

import { ExecutionProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { GetProjectExecutionOverviewUseCase } from './features/get-project-execution-overview/get-project-execution-overview.use-case';

const PROJECT_OVERVIEW_REGISTRATION = Symbol('ProjectOverviewRegistration');

@Module({ imports: [IdentityModule, TestManagementModule, TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunExecution])],
  providers: [ExecutionProjectOwnershipAdapter, GetProjectExecutionOverviewUseCase,
    { provide: PROJECT_OVERVIEW_REGISTRATION,
      inject: [ProjectExecutionOverviewRegistry, GetProjectExecutionOverviewUseCase],
      useFactory: (registry: ProjectExecutionOverviewRegistry, query: GetProjectExecutionOverviewUseCase) => ({
        onModuleInit: () => registry.register((projectId) => query.execute({ projectId })),
      }),
    }] })
export class TestExecutionModule {}
