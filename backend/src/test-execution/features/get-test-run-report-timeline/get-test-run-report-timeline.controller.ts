import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunReportTimelineUseCase } from './get-test-run-report-timeline.use-case';

@ApiTags('TestRunReports')
@Controller('projects/:projectId/test-runs/:runId/reports')
export class GetTestRunReportTimelineController {
  constructor(private readonly operation: GetTestRunReportTimelineUseCase) {}

  @Get('timeline')
  @ApiOperation({ operationId: 'TestRunReportsController_timeline', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  timeline(@Query('build') build?: string) {
    return this.operation.execute({ build });
  }
}
