import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { AutomationActivityTime, ExecutionAutomationHealthReader } from '../../test-management/public/automation-health-evidence.registry';
import { GetLatestAutomationActivityUseCase } from '../features/get-latest-automation-activity/get-latest-automation-activity.use-case';
import { ListGithubAutomationProjectsUseCase } from '../features/list-github-automation-projects/list-github-automation-projects.use-case';
@Injectable()
export class ExecutionAutomationHealthFacade implements ExecutionAutomationHealthReader {
  constructor(private readonly projects: ListGithubAutomationProjectsUseCase, private readonly activity: GetLatestAutomationActivityUseCase) { }
  githubProjectIds(scope: DatabaseTransactionScope): Promise<number[]> { return this.projects.execute({ scope }); }
  latestExecutionTimes(scope: DatabaseTransactionScope): Promise<AutomationActivityTime[]> { return this.activity.execute({ scope }); }
}
