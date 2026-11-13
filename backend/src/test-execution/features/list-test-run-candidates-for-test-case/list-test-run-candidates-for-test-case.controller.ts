import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunCandidatesForTestCaseUseCase } from './list-test-run-candidates-for-test-case.use-case';

@ApiTags('TestRuns')
@Controller()
export class ListTestRunCandidatesForTestCaseController {
  constructor(private readonly operation: ListTestRunCandidatesForTestCaseUseCase) {}

  @Get('test-cases/:id/test-run-candidates')
  @ApiOperation({ operationId: 'TestRunsController_findCandidatesForTestCase', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestCase')
  findCandidatesForTestCase(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ testCaseId: id });
  }
}
