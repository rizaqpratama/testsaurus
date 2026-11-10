import { Controller, Delete, HttpCode, HttpStatus, Param, ParseIntPipe, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteTestCaseMetadataKeyUseCase } from './delete-test-case-metadata-key.use-case';

@ApiTags('TestCases')
@Controller()
export class DeleteTestCaseMetadataKeyController {
  constructor(private readonly operation: DeleteTestCaseMetadataKeyUseCase) {}

  @Delete('test-cases/:id/metadata/:key')
  @ApiOperation({ operationId: 'TestCasesController_deleteMetadataKey', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TEST_CASES, 'TestCase')
  deleteMetadataKey(
    @Param('id', ParseIntPipe) id: number,
    @Param('key') key: string,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, key, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
