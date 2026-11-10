import { Controller, Delete, HttpCode, HttpStatus, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteTestCaseUseCase } from './delete-test-case.use-case';

@ApiTags('TestCases')
@Controller()
export class DeleteTestCaseController {
  constructor(private readonly operation: DeleteTestCaseUseCase) {}

  @Delete('test-cases/:id')
  @ApiOperation({ operationId: 'TestCasesController_remove', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TEST_CASES, 'TestCase')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @Query('confirm') confirm: string | undefined,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null }, confirm });
  }
}
