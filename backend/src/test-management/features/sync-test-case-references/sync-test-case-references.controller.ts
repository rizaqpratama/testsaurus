import { Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { SyncTestCaseReferencesUseCase } from './sync-test-case-references.use-case';

@ApiTags('TestCases')
@Controller()
export class SyncTestCaseReferencesController {
  constructor(private readonly operation: SyncTestCaseReferencesUseCase) {}

  @Post('projects/:projectId/test-cases/sync-ref-ids')
  @ApiOperation({ operationId: 'TestCasesController_syncRefIds', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  syncRefIds(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ projectId, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
