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
import { DispatchTestRunToGithubUseCase } from './dispatch-test-run-to-github.use-case';

@ApiTags('TestRuns')
@Controller()
export class DispatchTestRunToGithubController {
  constructor(private readonly operation: DispatchTestRunToGithubUseCase) {}

  @Post('test-runs/:id/github/dispatch')
  @ApiOperation({ operationId: 'TestRunsController_dispatchToGithub', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  dispatchToGithub(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.operation.execute({ id, actor: {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    } });
  }
}
