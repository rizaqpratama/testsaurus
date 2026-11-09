import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListDashboardAutomationTestRunsUseCase } from './list-dashboard-automation-test-runs.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ListDashboardAutomationTestRunsController {
  constructor(private readonly operation: ListDashboardAutomationTestRunsUseCase) {}

  @Get('dashboard-automation-test-runs')
  @ApiOperation({ operationId: 'AutomationReportingController_selections', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  selections(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
