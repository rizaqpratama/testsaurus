import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetGithubDispatchScheduleUseCase } from './get-github-dispatch-schedule.use-case';

@ApiTags('TestRuns')
@Controller()
export class GetGithubDispatchScheduleController {
  constructor(private readonly operation: GetGithubDispatchScheduleUseCase) {}

  @Get('test-runs/:id/github/schedule')
  @ApiOperation({ operationId: 'TestRunsController_getGithubDispatchSchedule', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  getGithubDispatchSchedule(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ testRunId: id });
  }
}
