import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunsByTestCaseUseCase } from './list-test-runs-by-test-case.use-case';

@ApiTags('TestRuns')
@Controller()
export class ListTestRunsByTestCaseController {
  constructor(private readonly operation: ListTestRunsByTestCaseUseCase) {}

  @Get('test-cases/:id/test-runs')
  @ApiOperation({ operationId: 'TestRunsController_findByTestCase', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestCase')
  findByTestCase(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ testCaseId: id });
  }
}
