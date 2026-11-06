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
import { RemoveTestRunItemUseCase } from './remove-test-run-item.use-case';

@ApiTags('TestRuns')
@Controller()
export class RemoveTestRunItemController {
  constructor(private readonly operation: RemoveTestRunItemUseCase) {}

  @Delete('test-run-items/:id')
  @ApiOperation({ operationId: 'TestRunsController_removeItem', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  removeItem(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ itemId: id, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
