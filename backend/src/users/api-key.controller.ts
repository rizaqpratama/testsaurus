import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { ApiKeyService } from './api-key.service';
import { UsersService } from './users.service';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { ApiKeyResponseDto } from './dto/api-key-response.dto';
import { User } from './user.entity';

@Controller('users/me/api-keys')
export class ApiKeyController {
  constructor(
    private readonly apiKeyService: ApiKeyService,
    private readonly usersService: UsersService,
  ) {}

  @Post()
  async create(
    @Body() dto: CreateApiKeyDto,
    @Req() req: { user: User },
  ): Promise<{ key: ApiKeyResponseDto; plainKey: string }> {
    if (dto.scopes?.length && !req.user.isSuperAdmin) {
      const effective = await this.usersService.getUserEffectiveScopes(req.user.id);
      const invalid = dto.scopes.filter((s) => !effective.has(s));
      if (invalid.length) {
        throw new ForbiddenException(`You do not have the following scopes: ${invalid.join(', ')}`);
      }
    }
    return this.apiKeyService.generate(req.user.id, dto);
  }

  @Get()
  async list(@Req() req: { user: User }): Promise<ApiKeyResponseDto[]> {
    return this.apiKeyService.listForUser(req.user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ): Promise<void> {
    await this.apiKeyService.revoke(id, req.user.id);
  }
}
