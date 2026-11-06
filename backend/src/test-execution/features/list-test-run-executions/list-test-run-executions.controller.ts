import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunExecutionsQueryDto } from '../../../test-runs/dto/list-test-run-executions.dto';
import { ListTestRunExecutionsUseCase } from './list-test-run-executions.use-case';

@ApiTags('TestRuns')
@Controller()
export class ListTestRunExecutionsController {
  constructor(private readonly operation: ListTestRunExecutionsUseCase) {}

  @Get('test-runs/:id/executions')
  @ApiOperation({ operationId: 'TestRunsController_listExecutions', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  listExecutions(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ListTestRunExecutionsQueryDto,
  ) {
    return this.operation.execute({ runId: id, query });
  }
}
