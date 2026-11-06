import {
  Controller,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { TriggerGithubDispatchScheduleUseCase } from './trigger-github-dispatch-schedule.use-case';

@ApiTags('TestRuns')
@Controller()
export class TriggerGithubDispatchScheduleController {
  constructor(private readonly operation: TriggerGithubDispatchScheduleUseCase) {}

  @Post('test-runs/:id/github/schedule/trigger')
  @ApiOperation({ operationId: 'TestRunsController_triggerGithubDispatchSchedule', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  triggerGithubDispatchSchedule(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ testRunId: id });
  }
}
