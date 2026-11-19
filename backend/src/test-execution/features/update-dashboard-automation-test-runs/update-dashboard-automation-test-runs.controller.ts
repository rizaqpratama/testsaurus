import { Body, Controller, Param, ParseIntPipe, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateDashboardAutomationTestRunsDto } from './update-dashboard-automation-test-runs.dto';
import { UpdateDashboardAutomationTestRunsUseCase } from './update-dashboard-automation-test-runs.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class UpdateDashboardAutomationTestRunsController {
  constructor(private readonly operation: UpdateDashboardAutomationTestRunsUseCase) {}

  @Patch('dashboard-automation-test-runs')
  @ApiOperation({ operationId: 'AutomationReportingController_updateSelections', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS)
  updateSelections(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: UpdateDashboardAutomationTestRunsDto,
    @Req() req: any,
  ) {
    return this.operation.execute({
      projectId,
      addTestRunIds: dto.addTestRunIds,
      removeTestRunIds: dto.removeTestRunIds,
      actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
    });
  }
}
