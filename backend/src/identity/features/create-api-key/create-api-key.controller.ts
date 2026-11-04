import { ApiTags } from '@nestjs/swagger';
import { ApiKeyResponseDto } from '../../domain/api-key-response.dto';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Post, Body, Req } from '@nestjs/common';
import { IdentityPrincipal } from '../../public/identity.types';
import { CreateApiKeyUseCase } from './create-api-key.use-case';
import { CreateApiKeyDto } from './create-api-key.dto';

@ApiTags('ApiKey')
@Controller('users/me/api-keys')
export class CreateApiKeyController {
  constructor(private readonly operation: CreateApiKeyUseCase) {}
  @Post('')
  @ApiOperation({ operationId: 'ApiKeyController_create', summary: undefined })
  create(@Body() dto: CreateApiKeyDto, @Req() req: { user: IdentityPrincipal }): Promise<{ key: ApiKeyResponseDto; plainKey: string }> { return this.operation.execute({ user: req.user, dto }); }
}
