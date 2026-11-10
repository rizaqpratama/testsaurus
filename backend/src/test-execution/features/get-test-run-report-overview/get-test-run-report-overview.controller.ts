import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunReportOverviewUseCase } from './get-test-run-report-overview.use-case';

@ApiTags('TestRunReports')
@Controller('projects/:projectId/test-runs/:runId/reports')
export class GetTestRunReportOverviewController {
  constructor(private readonly operation: GetTestRunReportOverviewUseCase) {}

  @Get()
  @ApiOperation({ operationId: 'TestRunReportsController_overview', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  overview(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query('build', ParseIntPipe) build: number) {
    return this.operation.execute({ projectId, runId, build });
  }
}
