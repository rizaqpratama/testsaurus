import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListAutomationFailureRateContributorsUseCase } from './list-automation-failure-rate-contributors.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ListAutomationFailureRateContributorsController {
  constructor(private readonly operation: ListAutomationFailureRateContributorsUseCase) {}

  @Get('automation-failure-rate/snapshots/:snapshotId/contributors')
  @ApiOperation({ operationId: 'AutomationReportingController_contributors', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  contributors(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('snapshotId', ParseIntPipe) snapshotId: number,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('testRunId') testRunId?: string,
  ) {
    return this.operation.execute({
      projectId,
      snapshotId,
      page: page === undefined ? 1 : Number(page),
      limit: limit === undefined ? 20 : Number(limit),
      testRunId: testRunId === undefined ? undefined : Number(testRunId),
    });
  }
}
