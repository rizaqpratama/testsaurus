import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunExecutionUseCase } from './get-test-run-execution.use-case';

@ApiTags('TestRuns')
@Controller()
export class GetTestRunExecutionController {
  constructor(private readonly operation: GetTestRunExecutionUseCase) {}

  @Get('test-runs/:id/executions/:executionId')
  @ApiOperation({ operationId: 'TestRunsController_findExecution', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  findExecution(
    @Param('id', ParseIntPipe) id: number,
    @Param('executionId', ParseIntPipe) executionId: number,
  ) {
    return this.operation.execute({ runId: id, executionId });
  }
}
