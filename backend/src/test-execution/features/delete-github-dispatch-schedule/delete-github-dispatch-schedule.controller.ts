import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteGithubDispatchScheduleUseCase } from './delete-github-dispatch-schedule.use-case';

@ApiTags('TestRuns')
@Controller()
export class DeleteGithubDispatchScheduleController {
  constructor(private readonly operation: DeleteGithubDispatchScheduleUseCase) {}

  @Delete('test-runs/:id/github/schedule')
  @ApiOperation({ operationId: 'TestRunsController_deleteGithubDispatchSchedule', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  deleteGithubDispatchSchedule(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ testRunId: id });
  }
}
