import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityModule } from '../identity/identity.module';
import { ProjectExecutionOverviewRegistry } from '../test-management/public/project-execution-overview.registry';
import { TestManagementModule } from '../test-management/test-management.module';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { GetLatestAutomationActivityUseCase } from './features/get-latest-automation-activity/get-latest-automation-activity.use-case';
import { ListGithubAutomationProjectsUseCase } from './features/list-github-automation-projects/list-github-automation-projects.use-case';
import { ExecutionAutomationHealthFacade } from './public/execution-automation-health.facade';

import { ExecutionProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { GetProjectExecutionOverviewUseCase } from './features/get-project-execution-overview/get-project-execution-overview.use-case';

const PROJECT_OVERVIEW_REGISTRATION = Symbol('ProjectOverviewRegistration');

@Module({
  imports: [IdentityModule, TestManagementModule, TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunExecution])],
  providers: [ExecutionAutomationHealthFacade, ListGithubAutomationProjectsUseCase, GetLatestAutomationActivityUseCase, ExecutionProjectOwnershipAdapter, GetProjectExecutionOverviewUseCase,
    {
      provide: PROJECT_OVERVIEW_REGISTRATION,
      inject: [ProjectExecutionOverviewRegistry, GetProjectExecutionOverviewUseCase],
      useFactory: (registry: ProjectExecutionOverviewRegistry, query: GetProjectExecutionOverviewUseCase) => ({
        onModuleInit: () => registry.register((projectId) => query.execute({ projectId })),
      }),
    }], exports: [ExecutionAutomationHealthFacade]
})
export class TestExecutionModule {}
