import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunUseCase } from './get-test-run.use-case';

@ApiTags('TestRuns')
@Controller()
export class GetTestRunController {
  constructor(private readonly operation: GetTestRunUseCase) {}

  @Get('test-runs/:id')
  @ApiOperation({ operationId: 'TestRunsController_findOne', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Query('executionId') executionId?: string,
    @Query('includeItems') includeItems?: string,
  ) {
    const parsed = executionId != null ? Number(executionId) : undefined;
    const resolvedExecutionId = Number.isFinite(parsed) ? parsed : undefined;
    const shouldIncludeItems = includeItems == null
      ? true
      : !['false', '0'].includes(String(includeItems).trim().toLowerCase());
    return this.operation.execute({ id, executionId: resolvedExecutionId, includeItems: shouldIncludeItems });
  }
}
