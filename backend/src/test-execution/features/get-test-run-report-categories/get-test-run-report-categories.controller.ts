import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunReportCategoriesUseCase } from './get-test-run-report-categories.use-case';

@ApiTags('TestRunReports')
@Controller('projects/:projectId/test-runs/:runId/reports')
export class GetTestRunReportCategoriesController {
  constructor(private readonly operation: GetTestRunReportCategoriesUseCase) {}

  @Get('categories')
  @ApiOperation({ operationId: 'TestRunReportsController_categories', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  categories(@Query('build') build?: string) {
    return this.operation.execute({ build });
  }
}
