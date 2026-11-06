import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetAutomationFailureRateHistoryUseCase } from './get-automation-failure-rate-history.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class GetAutomationFailureRateHistoryController {
  constructor(private readonly operation: GetAutomationFailureRateHistoryUseCase) {}

  @Get('automation-failure-rate/history')
  @ApiOperation({ operationId: 'AutomationReportingController_history', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  history(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.operation.execute({ projectId, period: { from, to } });
  }
}
