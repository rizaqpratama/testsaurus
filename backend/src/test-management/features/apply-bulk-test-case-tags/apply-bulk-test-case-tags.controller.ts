import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ApplyBulkTestCaseTagsUseCase } from './apply-bulk-test-case-tags.use-case';
import { BulkTestCaseTagsDto } from './bulk-test-case-tags.dto';

@ApiTags('TestCases')
@Controller()
export class ApplyBulkTestCaseTagsController {
  constructor(private readonly operation: ApplyBulkTestCaseTagsUseCase) {}

  @Post('projects/:projectId/test-cases/tags')
  @ApiOperation({ operationId: 'TestCasesController_applyBulkTags', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  applyBulkTags(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: BulkTestCaseTagsDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ projectId, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
