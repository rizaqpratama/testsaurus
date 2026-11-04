import { ApiTags } from '@nestjs/swagger';
import { ApiKeyResponseDto } from '../../domain/api-key-response.dto';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Get, Req } from '@nestjs/common';
import { IdentityPrincipal } from '../../public/identity.types';
import { ListApiKeysUseCase } from './list-api-keys.use-case';

@ApiTags('ApiKey')
@Controller('users/me/api-keys')
export class ListApiKeysController {
  constructor(private readonly operation: ListApiKeysUseCase) {}
  @Get('')
  @ApiOperation({ operationId: 'ApiKeyController_list', summary: undefined })
  list(@Req() req: { user: IdentityPrincipal }): Promise<ApiKeyResponseDto[]> { return this.operation.execute({ userId: req.user.id }); }
}
