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
} from '@nestjs/common';
import { ApiKeyService } from './api-key.service';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { ApiKeyResponseDto } from './dto/api-key-response.dto';
import { User } from './user.entity';

@Controller('users/me/api-keys')
export class ApiKeyController {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  @Post()
  async create(
    @Body() dto: CreateApiKeyDto,
    @Req() req: { user: User },
  ): Promise<{ key: ApiKeyResponseDto; plainKey: string }> {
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
