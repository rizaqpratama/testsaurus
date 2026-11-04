import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Delete, Req, Param, ParseIntPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { IdentityPrincipal } from '../../public/identity.types';
import { RevokeApiKeyUseCase } from './revoke-api-key.use-case';

@ApiTags('ApiKey')
@Controller('users/me/api-keys')
export class RevokeApiKeyController {
  constructor(private readonly operation: RevokeApiKeyUseCase) {}
  @Delete(':id')
  @ApiOperation({ operationId: 'ApiKeyController_revoke', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(@Param('id', ParseIntPipe) id: number, @Req() req: { user: IdentityPrincipal }): Promise<void> { return this.operation.execute({ id, userId: req.user.id }); }
}
