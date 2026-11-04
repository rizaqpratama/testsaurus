import { Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { AddTestCaseTagUseCase } from './add-test-case-tag.use-case';

@ApiTags('TestCases')
@Controller()
export class AddTestCaseTagController {
  constructor(private readonly operation: AddTestCaseTagUseCase) {}

  @Post('test-cases/:testCaseId/tags/:tagId')
  @ApiOperation({ operationId: 'TestCasesController_addTag', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  addTag(
    @Param('testCaseId', ParseIntPipe) testCaseId: number,
    @Param('tagId', ParseIntPipe) tagId: number,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ testCaseId, tagId, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
