import { Body, Controller, Param, ParseIntPipe, Put, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ReplaceDashboardAutomationTestRunsDto } from './replace-dashboard-automation-test-runs.dto';
import { ReplaceDashboardAutomationTestRunsUseCase } from './replace-dashboard-automation-test-runs.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ReplaceDashboardAutomationTestRunsController {
  constructor(private readonly operation: ReplaceDashboardAutomationTestRunsUseCase) {}

  @Put('dashboard-automation-test-runs')
  @ApiOperation({ operationId: 'AutomationReportingController_replace', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS)
  replace(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ReplaceDashboardAutomationTestRunsDto,
    @Req() req: any,
  ) {
    return this.operation.execute({
      projectId,
      testRunIds: dto.testRunIds,
      actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
    });
  }
}
