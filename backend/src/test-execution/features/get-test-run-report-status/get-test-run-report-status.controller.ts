import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunReportStatusUseCase } from './get-test-run-report-status.use-case';

@ApiTags('TestRunReports')
@Controller('projects/:projectId/test-runs/:runId/reports')
export class GetTestRunReportStatusController {
  constructor(private readonly operation: GetTestRunReportStatusUseCase) {}

  @Get('status')
  @ApiOperation({ operationId: 'TestRunReportsController_status', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  status(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query('build', ParseIntPipe) build: number) {
    return this.operation.execute({ projectId, runId, build });
  }
}
