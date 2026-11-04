import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateTestCaseDto } from './create-test-case.dto';
import { CreateTestCaseUseCase } from './create-test-case.use-case';

@ApiTags('TestCases')
@Controller()
export class CreateTestCaseController {
  constructor(private readonly operation: CreateTestCaseUseCase) {}

  @Post('folders/:folderId/test-cases')
  @ApiOperation({ operationId: 'TestCasesController_create', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  create(
    @Param('folderId', ParseIntPipe) folderId: number,
    @Body() dto: CreateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ folderId, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
