import { Controller, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { RegenerateTestRunReportUseCase } from './regenerate-test-run-report.use-case';

@ApiTags('TestRunReports')
@Controller('projects/:projectId/test-runs/:runId/reports')
export class RegenerateTestRunReportController {
  constructor(private readonly operation: RegenerateTestRunReportUseCase) {}

  @Post('regenerate')
  @ApiOperation({ operationId: 'TestRunReportsController_regenerate', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  regenerate(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query('build', ParseIntPipe) build: number) {
    return this.operation.execute({ projectId, runId, build });
  }
}
