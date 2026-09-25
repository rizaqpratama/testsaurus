import { Body, Controller, Get, Param, ParseIntPipe, Put, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../common/guards/auth.guard';
import { ProjectScopeGuard } from '../common/guards/project-scope.guard';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { AutomationDashboardService } from './automation-dashboard.service';
import { AutomationReportingService } from './automation-reporting.service';
import { QueryAutomationDashboardDto } from './dto/query-automation-dashboard.dto';
import { ReplaceDashboardAutomationTestRunsDto } from './dto/replace-dashboard-automation-test-runs.dto';

@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class AutomationReportingController {
  constructor(
    private readonly service: AutomationReportingService,
    private readonly dashboardService: AutomationDashboardService,
  ) {}
  @Get('dashboard-automation-test-runs') @RequireScope(Scope.READ_TEST_RUNS)
  selections(@Param('projectId', ParseIntPipe) projectId: number) { return this.service.selections(projectId); }
  @Put('dashboard-automation-test-runs') @RequireScope(Scope.WRITE_TEST_RUNS)
  replace(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: ReplaceDashboardAutomationTestRunsDto, @Req() req: any) {
    return this.service.replaceSelections(projectId, dto.testRunIds, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }
  @Get('automation-failure-rate') @RequireScope(Scope.READ_TEST_RUNS)
  quality(@Param('projectId', ParseIntPipe) projectId: number) { return this.service.quality(projectId); }
  @Get('automation-dashboard') @RequireScope(Scope.READ_TEST_RUNS)
  dashboard(@Param('projectId', ParseIntPipe) projectId: number, @Query() query: QueryAutomationDashboardDto) {
    return this.dashboardService.getDashboard(projectId, query);
  }
}
