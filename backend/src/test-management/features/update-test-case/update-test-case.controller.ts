import { Body, Controller, Param, ParseIntPipe, Patch, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateTestCaseDto } from './update-test-case.dto';
import { UpdateTestCaseUseCase } from './update-test-case.use-case';

@ApiTags('TestCases')
@Controller()
export class UpdateTestCaseController {
  constructor(private readonly operation: UpdateTestCaseUseCase) {}

  @Patch('test-cases/:id')
  @ApiOperation({ operationId: 'TestCasesController_update', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
