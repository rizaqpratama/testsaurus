import {
  BadRequestException,
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Put,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpsertGithubDispatchScheduleDto } from '../../../test-runs/dto/github-dispatch-schedule.dto';
import { UpsertGithubDispatchScheduleUseCase } from './upsert-github-dispatch-schedule.use-case';

@ApiTags('TestRuns')
@Controller()
export class UpsertGithubDispatchScheduleController {
  constructor(private readonly operation: UpsertGithubDispatchScheduleUseCase) {}

  @Put('test-runs/:id/github/schedule')
  @ApiOperation({ operationId: 'TestRunsController_upsertGithubDispatchSchedule', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  upsertGithubDispatchSchedule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertGithubDispatchScheduleDto,
    @Req() req: { user?: User },
  ) {
    const actorUserId = req.user?.id;
    if (!actorUserId) {
      throw new BadRequestException('Authenticated user is required');
    }
    return this.operation.execute({ testRunId: id, actorUserId, payload: dto });
  }
}
