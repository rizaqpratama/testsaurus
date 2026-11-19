import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunCandidatesForTestCasesDto } from './list-test-run-candidates-for-test-cases.dto';
import { ListTestRunCandidatesForTestCasesUseCase } from './list-test-run-candidates-for-test-cases.use-case';

@ApiTags('TestRuns')
@Controller()
export class ListTestRunCandidatesForTestCasesController {
  constructor(private readonly operation: ListTestRunCandidatesForTestCasesUseCase) {}

  @Post('projects/:projectId/test-run-candidates')
  @ApiOperation({ operationId: 'TestRunsController_findCandidatesForTestCases', summary: undefined })
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.READ_TEST_RUNS)
  findCandidatesForTestCases(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ListTestRunCandidatesForTestCasesDto,
  ) {
    return this.operation.execute({ projectId, testCaseIds: dto.testCaseIds });
  }
}
