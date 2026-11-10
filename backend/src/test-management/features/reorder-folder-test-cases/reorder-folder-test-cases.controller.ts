import { Body, Controller, Param, ParseIntPipe, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ReorderFolderTestCasesUseCase } from './reorder-folder-test-cases.use-case';
import { ReorderTestCasesDto } from './reorder-test-cases.dto';

@ApiTags('TestCases')
@Controller()
export class ReorderFolderTestCasesController {
  constructor(private readonly operation: ReorderFolderTestCasesUseCase) {}

  @Put('folders/:folderId/test-cases/order')
  @ApiOperation({ operationId: 'TestCasesController_reorderFolderTestCases', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  reorderFolderTestCases(
    @Param('folderId', ParseIntPipe) folderId: number,
    @Body() dto: ReorderTestCasesDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ folderId, orderedIds: dto.orderedIds, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
