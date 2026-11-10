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
import { SyncGithubBuildUseCase } from './sync-github-build.use-case';

@ApiTags('TestRuns')
@Controller()
export class SyncGithubBuildController {
  constructor(private readonly operation: SyncGithubBuildUseCase) {}

  @Post('test-runs/:id/github/sync')
  @ApiOperation({ operationId: 'TestRunsController_syncGithubBuild', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  syncGithubBuild(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.operation.execute({ id, actor: {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    } });
  }
}
