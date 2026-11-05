import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GherkinIssuesQueryDto } from './gherkin-issues-query.dto';
import { ScanTestCaseGherkinIssuesUseCase } from './scan-test-case-gherkin-issues.use-case';

@ApiTags('TestCases')
@Controller()
export class ScanTestCaseGherkinIssuesController {
  constructor(private readonly operation: ScanTestCaseGherkinIssuesUseCase) {}

  @Get('projects/:projectId/test-cases/gherkin-issues')
  @ApiOperation({ operationId: 'TestCasesController_scanGherkinIssues', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  scanGherkinIssues(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: GherkinIssuesQueryDto,
  ) {
    return this.operation.execute({ projectId, query });
  }
}
