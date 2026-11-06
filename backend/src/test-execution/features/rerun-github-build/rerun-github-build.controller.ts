import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { TriggerExecutionDto } from '../../../test-runs/dto/trigger-execution.dto';
import { RerunGithubBuildUseCase } from './rerun-github-build.use-case';

@ApiTags('TestRuns')
@Controller()
export class RerunGithubBuildController {
  constructor(private readonly operation: RerunGithubBuildUseCase) {}

  @Post('test-runs/:id/github/rerun')
  @ApiOperation({ operationId: 'TestRunsController_rerunGithubBuild', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  rerunGithubBuild(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user?: User },
    @Body() dto?: TriggerExecutionDto,
  ) {
    return this.operation.execute({ id, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null }, executionId: dto?.executionId });
  }
}
