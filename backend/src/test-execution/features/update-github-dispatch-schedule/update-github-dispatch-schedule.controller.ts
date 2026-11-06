import {
  BadRequestException,
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateGithubDispatchScheduleDto } from '../../../test-runs/dto/github-dispatch-schedule.dto';
import { UpdateGithubDispatchScheduleUseCase } from './update-github-dispatch-schedule.use-case';

@ApiTags('TestRuns')
@Controller()
export class UpdateGithubDispatchScheduleController {
  constructor(private readonly operation: UpdateGithubDispatchScheduleUseCase) {}

  @Patch('test-runs/:id/github/schedule')
  @ApiOperation({ operationId: 'TestRunsController_updateGithubDispatchSchedule', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  updateGithubDispatchSchedule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGithubDispatchScheduleDto,
    @Req() req: { user?: User },
  ) {
    const actorUserId = req.user?.id;
    if (!actorUserId) {
      throw new BadRequestException('Authenticated user is required');
    }
    return this.operation.execute({ testRunId: id, actorUserId, payload: dto });
  }
}
