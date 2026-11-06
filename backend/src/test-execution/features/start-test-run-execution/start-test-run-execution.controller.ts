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
import { StartTestRunExecutionUseCase } from './start-test-run-execution.use-case';

@ApiTags('TestRuns')
@Controller()
export class StartTestRunExecutionController {
  constructor(private readonly operation: StartTestRunExecutionUseCase) {}

  @Post('test-runs/:id/executions')
  @ApiOperation({ operationId: 'TestRunsController_startNewExecution', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  startNewExecution(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.operation.execute({ runId: id, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
