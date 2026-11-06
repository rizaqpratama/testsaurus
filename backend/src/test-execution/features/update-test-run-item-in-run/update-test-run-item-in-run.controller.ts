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
import { UpdateTestRunItemDto } from '../../../test-runs/dto/update-test-run-item.dto';
import { UpdateTestRunItemInRunUseCase } from './update-test-run-item-in-run.use-case';

type AuthenticatedRequest = {
  user?: User;
  [API_KEY_AUTH_FLAG]?: boolean;
};

@ApiTags('TestRuns')
@Controller()
export class UpdateTestRunItemInRunController {
  constructor(private readonly operation: UpdateTestRunItemInRunUseCase) {}

  @Patch('runs/:runId/items/:itemId')
  @ApiOperation({ operationId: 'TestRunsController_updateRunItem', summary: undefined })
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  updateRunItem(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: UpdateTestRunItemDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.operation.execute({ testRunId: runId, itemId, dto, actor: {
        id: req.user?.id ?? null,
        sub: req.user?.auth0Sub ?? null,
      }, auth: { isApiKey: req[API_KEY_AUTH_FLAG] === true } });
  }
}
