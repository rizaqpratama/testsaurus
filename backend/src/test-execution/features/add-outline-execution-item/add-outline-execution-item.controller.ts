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
import { AddOutlineExecutionItemDto } from '../../../test-runs/dto/add-outline-execution-item.dto';
import { AddOutlineExecutionItemUseCase } from './add-outline-execution-item.use-case';

@ApiTags('TestRuns')
@Controller()
export class AddOutlineExecutionItemController {
  constructor(private readonly operation: AddOutlineExecutionItemUseCase) {}

  @Post('test-runs/:runId/executions/:executionId/outline-items')
  @ApiOperation({ operationId: 'TestRunsController_addOutlineExecutionItem', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  addOutlineExecutionItem(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('executionId', ParseIntPipe) executionId: number,
    @Body() dto: AddOutlineExecutionItemDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ runId, executionId, rowRef: dto.rowRef, actor: {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    } });
  }
}
