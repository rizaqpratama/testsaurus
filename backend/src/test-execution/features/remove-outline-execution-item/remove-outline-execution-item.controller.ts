import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { RemoveOutlineExecutionItemUseCase } from './remove-outline-execution-item.use-case';

@ApiTags('TestRuns')
@Controller()
export class RemoveOutlineExecutionItemController {
  constructor(private readonly operation: RemoveOutlineExecutionItemUseCase) {}

  @Delete('test-runs/:runId/executions/:executionId/outline-items/:itemId')
  @ApiOperation({ operationId: 'TestRunsController_removeOutlineExecutionItem', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  removeOutlineExecutionItem(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('executionId', ParseIntPipe) executionId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ runId, executionId, itemId, actor: {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    } });
  }
}
