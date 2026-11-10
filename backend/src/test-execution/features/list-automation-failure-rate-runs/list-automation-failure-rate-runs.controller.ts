import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListAutomationFailureRateRunsUseCase } from './list-automation-failure-rate-runs.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ListAutomationFailureRateRunsController {
  constructor(private readonly operation: ListAutomationFailureRateRunsUseCase) {}

  @Get('automation-failure-rate/snapshots/:snapshotId/runs')
  @ApiOperation({ operationId: 'AutomationReportingController_runSummaries', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  runSummaries(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('snapshotId', ParseIntPipe) snapshotId: number,
  ) {
    return this.operation.execute({ projectId, snapshotId });
  }
}
