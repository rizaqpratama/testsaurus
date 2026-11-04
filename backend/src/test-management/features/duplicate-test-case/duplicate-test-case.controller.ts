import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DuplicateTestCaseDto } from './duplicate-test-case.dto';
import { DuplicateTestCaseUseCase } from './duplicate-test-case.use-case';

@ApiTags('TestCases')
@Controller()
export class DuplicateTestCaseController {
  constructor(private readonly operation: DuplicateTestCaseUseCase) {}

  @Post('test-cases/:id/duplicate')
  @ApiOperation({ operationId: 'TestCasesController_duplicate', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  duplicate(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DuplicateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
