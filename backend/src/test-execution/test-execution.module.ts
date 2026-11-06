import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityModule } from '../identity/identity.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { ScheduleExecution } from '../scheduler/entities/schedule-execution.entity';
import { ProjectExecutionOverviewRegistry } from '../test-management/public/project-execution-overview.registry';
import { TestManagementModule } from '../test-management/test-management.module';
import { TestRunsModule } from '../test-runs/test-runs.module';
import { IsValidRegexConstraint } from './domain/is-valid-regex.validator';
import { TestRunArchivalPolicies } from './domain/test-run-archival-policies';
import { TestRunArchivalPolicyEntity } from './domain/test-run-archival-policy.entity';
import { TestRunExecution } from './domain/test-run-execution.entity';
import { TestRunItem } from './domain/test-run-item.entity';
import { TestRun } from './domain/test-run.entity';
import { CreateTestRunArchivalPolicyController } from './features/create-test-run-archival-policy/create-test-run-archival-policy.controller';
import { CreateTestRunArchivalPolicyUseCase } from './features/create-test-run-archival-policy/create-test-run-archival-policy.use-case';
import { DeleteTestRunArchivalPolicyController } from './features/delete-test-run-archival-policy/delete-test-run-archival-policy.controller';
import { DeleteTestRunArchivalPolicyUseCase } from './features/delete-test-run-archival-policy/delete-test-run-archival-policy.use-case';
import { GetLatestAutomationActivityUseCase } from './features/get-latest-automation-activity/get-latest-automation-activity.use-case';
import { ListGithubAutomationProjectsUseCase } from './features/list-github-automation-projects/list-github-automation-projects.use-case';
import { ListTestRunArchivalExecutionsController } from './features/list-test-run-archival-executions/list-test-run-archival-executions.controller';
import { ListTestRunArchivalExecutionsUseCase } from './features/list-test-run-archival-executions/list-test-run-archival-executions.use-case';
import { ListTestRunArchivalPoliciesController } from './features/list-test-run-archival-policies/list-test-run-archival-policies.controller';
import { ListTestRunArchivalPoliciesUseCase } from './features/list-test-run-archival-policies/list-test-run-archival-policies.use-case';
import { TestRunArchivalExecutor } from './features/run-test-run-archival/run-test-run-archival.executor';
import { RunTestRunArchivalUseCase } from './features/run-test-run-archival/run-test-run-archival.use-case';
import { TriggerTestRunArchivalPolicyController } from './features/trigger-test-run-archival-policy/trigger-test-run-archival-policy.controller';
import { TriggerTestRunArchivalPolicyUseCase } from './features/trigger-test-run-archival-policy/trigger-test-run-archival-policy.use-case';
import { UpdateTestRunArchivalPolicyController } from './features/update-test-run-archival-policy/update-test-run-archival-policy.controller';
import { UpdateTestRunArchivalPolicyUseCase } from './features/update-test-run-archival-policy/update-test-run-archival-policy.use-case';
import { ExecutionAutomationHealthFacade } from './public/execution-automation-health.facade';

import { ExecutionProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { GetProjectExecutionOverviewUseCase } from './features/get-project-execution-overview/get-project-execution-overview.use-case';

const PROJECT_OVERVIEW_REGISTRATION = Symbol('ProjectOverviewRegistration');

@Module({
  imports: [IdentityModule, TestManagementModule, SchedulerModule, TestRunsModule,
    TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunExecution, TestRunArchivalPolicyEntity, ScheduleExecution])],
  controllers: [
    ListTestRunArchivalPoliciesController, CreateTestRunArchivalPolicyController, UpdateTestRunArchivalPolicyController,
    DeleteTestRunArchivalPolicyController, TriggerTestRunArchivalPolicyController, ListTestRunArchivalExecutionsController,
  ],
  providers: [
    TestRunArchivalPolicies, IsValidRegexConstraint, TestRunArchivalExecutor, RunTestRunArchivalUseCase,
    ListTestRunArchivalPoliciesUseCase, CreateTestRunArchivalPolicyUseCase, UpdateTestRunArchivalPolicyUseCase,
    DeleteTestRunArchivalPolicyUseCase, TriggerTestRunArchivalPolicyUseCase, ListTestRunArchivalExecutionsUseCase,
    ExecutionAutomationHealthFacade, ListGithubAutomationProjectsUseCase, GetLatestAutomationActivityUseCase, ExecutionProjectOwnershipAdapter, GetProjectExecutionOverviewUseCase,
    {
      provide: PROJECT_OVERVIEW_REGISTRATION,
      inject: [ProjectExecutionOverviewRegistry, GetProjectExecutionOverviewUseCase],
      useFactory: (registry: ProjectExecutionOverviewRegistry, query: GetProjectExecutionOverviewUseCase) => ({
        onModuleInit: () => registry.register((projectId) => query.execute({ projectId })),
      }),
    }], exports: [ExecutionAutomationHealthFacade]
})
export class TestExecutionModule {}
