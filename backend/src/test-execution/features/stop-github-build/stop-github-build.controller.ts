import {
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
import { StopGithubBuildUseCase } from './stop-github-build.use-case';

@ApiTags('TestRuns')
@Controller()
export class StopGithubBuildController {
  constructor(private readonly operation: StopGithubBuildUseCase) {}

  @Post('test-runs/:id/github/stop')
  @ApiOperation({ operationId: 'TestRunsController_stopGithubBuild', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  stopGithubBuild(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.operation.execute({ id, actor: {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    } });
  }
}
