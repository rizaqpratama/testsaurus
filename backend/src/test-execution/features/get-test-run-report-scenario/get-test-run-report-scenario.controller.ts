import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunReportScenarioUseCase } from './get-test-run-report-scenario.use-case';

@ApiTags('TestRunReports')
@Controller('projects/:projectId/test-runs/:runId/reports')
export class GetTestRunReportScenarioController {
  constructor(private readonly operation: GetTestRunReportScenarioUseCase) {}

  @Get('scenarios/:scenarioUuid')
  @ApiOperation({ operationId: 'TestRunReportsController_scenario', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  scenario(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('scenarioUuid') scenarioUuid: string,
    @Query('build', ParseIntPipe) build: number,
    @Query('attempt') attempt?: string,
  ) {
    return this.operation.execute({ projectId, runId, build, scenarioUuid, attemptUuid: attempt });
  }
}
