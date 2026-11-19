import { Body, Controller, Param, ParseIntPipe, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpsertTestCaseMetadataUseCase } from './upsert-test-case-metadata.use-case';

@ApiTags('TestCases')
@Controller()
export class UpsertTestCaseMetadataController {
  constructor(private readonly operation: UpsertTestCaseMetadataUseCase) {}

  @Put('test-cases/:id/metadata')
  @ApiOperation({ operationId: 'TestCasesController_upsertMetadata', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  upsertMetadata(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { items: { key: string; value: string }[] },
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, items: body.items || [], actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
