import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { API_KEY_AUTH_FLAG } from '../../../identity/public/api-key.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateTestRunItemByTcRefIdDto } from '../../../test-runs/dto/update-test-run-item-by-tc-ref-id.dto';
import { UpdateTestRunItemByTcRefIdUseCase } from './update-test-run-item-by-tc-ref-id.use-case';

type AuthenticatedRequest = {
  user?: User;
  [API_KEY_AUTH_FLAG]?: boolean;
};

@ApiTags('TestRuns')
@Controller()
export class UpdateTestRunItemByTcRefIdController {
  constructor(private readonly operation: UpdateTestRunItemByTcRefIdUseCase) {}

  @Patch('test-runs/:runId/executions/:executionId/items/by-tc-ref-id')
  @ApiOperation({ operationId: 'TestRunsController_updateItemByTcRefId', summary: undefined })
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRun')
  updateItemByTcRefId(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('executionId', ParseIntPipe) executionId: number,
    @Body() dto: UpdateTestRunItemByTcRefIdDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const { tcRefId, ...update } = dto;
    return this.operation.execute({ testRunId: runId, executionId, tcRefId, dto: update, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null }, auth: { isApiKey: req[API_KEY_AUTH_FLAG] === true } });
  }
}
