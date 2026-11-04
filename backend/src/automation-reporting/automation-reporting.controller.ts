import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../identity/public/auth.guard';
import { ProjectScopeGuard } from '../identity/public/project-scope.guard';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { SuperAdminGuard } from '../identity/public/super-admin.guard';
import { AutomationReportingReader } from './automation-reporting-reader.service';
import { AutomationReportingService } from './automation-reporting.service';
import { BuildExclusionsService, UpdateBuildExclusionDto } from './build-exclusions.service';
import { ReplaceDashboardAutomationTestRunsDto } from './dto/replace-dashboard-automation-test-runs.dto';
import { UpdateDashboardAutomationTestRunsDto } from './dto/update-dashboard-automation-test-runs.dto';

@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class AutomationReportingController {
  constructor(
    private readonly service: AutomationReportingService,
    private readonly reader: AutomationReportingReader,
    private readonly exclusions: BuildExclusionsService,
  ) {}
  @Get('automation-failure-rate/build-exclusions')
  @RequireScope(Scope.READ_TEST_RUNS)
  projectBuildExclusions(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.exclusions.list(projectId);
  }
  @Get('automation-failure-rate/build-exclusions/:testRunId')
  @RequireScope(Scope.READ_TEST_RUNS)
  buildExclusions(@Param('projectId', ParseIntPipe) projectId: number, @Param('testRunId', ParseIntPipe) testRunId: number) {
    return this.exclusions.list(projectId, testRunId);
  }
  @Put('automation-failure-rate/build-exclusions/:executionId')
  @UseGuards(SuperAdminGuard)
  @RequireScope(Scope.READ_TEST_RUNS)
  updateBuildExclusion(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('executionId', ParseIntPipe) executionId: number,
    @Body() input: UpdateBuildExclusionDto, @Req() req: any,
  ) {
    return this.exclusions.update(projectId, executionId, input, req.user);
  }
  @Get('dashboard-automation-test-runs')
  @RequireScope(Scope.READ_TEST_RUNS)
  selections(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.selections(projectId);
  }
  @Put('dashboard-automation-test-runs')
  @RequireScope(Scope.WRITE_TEST_RUNS)
  replace(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ReplaceDashboardAutomationTestRunsDto,
    @Req() req: any,
  ) {
    return this.service.replaceSelections(projectId, dto.testRunIds, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
  }
  @Patch('dashboard-automation-test-runs')
  @RequireScope(Scope.WRITE_TEST_RUNS)
  updateSelections(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: UpdateDashboardAutomationTestRunsDto,
    @Req() req: any,
  ) {
    return this.service.updateSelections(projectId, dto.addTestRunIds, dto.removeTestRunIds, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
  }
  @Get('automation-failure-rate')
  @RequireScope(Scope.READ_TEST_RUNS)
  quality(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.quality(projectId);
  }
  @Get('automation-failure-rate/history')
  @RequireScope(Scope.READ_TEST_RUNS)
  history(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.reader.history(projectId, { from, to });
  }
  @Get('automation-failure-rate/snapshots/:snapshotId/runs')
  @RequireScope(Scope.READ_TEST_RUNS)
  runSummaries(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('snapshotId', ParseIntPipe) snapshotId: number,
  ) {
    return this.reader.runSummaries(projectId, snapshotId);
  }
  @Get('automation-failure-rate/snapshots/:snapshotId/contributors')
  @RequireScope(Scope.READ_TEST_RUNS)
  contributors(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('snapshotId', ParseIntPipe) snapshotId: number,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('testRunId') testRunId?: string,
  ) {
    return this.reader.contributors(
      projectId,
      snapshotId,
      page === undefined ? 1 : Number(page),
      limit === undefined ? 20 : Number(limit),
      testRunId === undefined ? undefined : Number(testRunId),
    );
  }
}
