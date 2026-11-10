import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListGithubDispatchScheduleExecutionsUseCase } from './list-github-dispatch-schedule-executions.use-case';

@ApiTags('TestRuns')
@Controller()
export class ListGithubDispatchScheduleExecutionsController {
  constructor(private readonly operation: ListGithubDispatchScheduleExecutionsUseCase) {}

  @Get('test-runs/:id/github/schedule/executions')
  @ApiOperation({ operationId: 'TestRunsController_listGithubDispatchScheduleExecutions', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  listGithubDispatchScheduleExecutions(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ testRunId: id });
  }
}
