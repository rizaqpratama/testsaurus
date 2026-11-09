import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import type { AllureReportOutcome, TestRunReportTreeView } from '@testsaurus/shared';
import { ReportTreeQueryDto } from './report-tree-query.dto';
import { ListTestRunReportTreeUseCase } from './list-test-run-report-tree.use-case';

@ApiTags('TestRunReports')
@Controller('projects/:projectId/test-runs/:runId/reports')
export class ListTestRunReportTreeController {
  constructor(private readonly operation: ListTestRunReportTreeUseCase) {}

  @Get('scenarios')
  @ApiOperation({ operationId: 'TestRunReportsController_scenarios', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  scenarios(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query() query: ReportTreeQueryDto,
  ) {
    return this.tree(projectId, runId, 'suites', query);
  }

  @Get('behaviors')
  @ApiOperation({ operationId: 'TestRunReportsController_behaviors', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  behaviors(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query() query: ReportTreeQueryDto,
  ) {
    return this.tree(projectId, runId, 'behaviors', query);
  }

  @Get('packages')
  @ApiOperation({ operationId: 'TestRunReportsController_packages', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  packages(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query() query: ReportTreeQueryDto,
  ) {
    return this.tree(projectId, runId, 'packages', query);
  }

  private tree(projectId: number, runId: number, view: TestRunReportTreeView, query: ReportTreeQueryDto) {
    const build = Number(query.build);
    return this.operation.execute({
      projectId,
      runId,
      build,
      view,
      query: {
        q: query.q,
        outcome: query.outcome as AllureReportOutcome | undefined,
        tag: query.tag,
        sort: query.sort,
        offset: query.offset,
        limit: query.limit,
      },
    });
  }
}
