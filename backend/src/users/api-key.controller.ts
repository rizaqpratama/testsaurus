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
  Logger,
} from '@nestjs/common';
import { ApiKeyService } from './api-key.service';
import { UsersService } from './users.service';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { ApiKeyResponseDto } from './dto/api-key-response.dto';
import { User } from './user.entity';

@Controller('users/me/api-keys')
export class ApiKeyController {
  private readonly logger = new Logger(ApiKeyController.name);

  constructor(
    private readonly apiKeyService: ApiKeyService,
    private readonly usersService: UsersService,
  ) {}

  @Post()
  async create(
    @Body() dto: CreateApiKeyDto,
    @Req() req: { user: User },
  ): Promise<{ key: ApiKeyResponseDto; plainKey: string }> {
    if (!req.user.isSuperAdmin) {
      if (dto.scopes?.length) {
        const effective = await this.usersService.getUserEffectiveScopes(req.user.id);
        const invalid = dto.scopes.filter((s) => !effective.has(s));
        if (invalid.length) {
          this.logger.warn(
            `User ${req.user.id} attempted to create an API key with unauthorized scope(s): ${invalid.join(', ')}`,
          );
          throw new ForbiddenException(`You do not have the following scopes: ${invalid.join(', ')}`);
        }
      }

      const memberProjectIds = await this.usersService.getUserProjectIds(req.user.id);

      // A key must never reach further than the user who created it: cap
      // `projectIds` to their own memberships, and — since omitting it means
      // "all projects" — default it to their memberships too rather than
      // leaving it null (which would grant every current and future project).
      // An explicit [] means "deny all" (per the DTO) and must pass through
      // unchanged, so this checks `!= undefined` (covers both undefined and
      // an explicit null, which would otherwise crash the filter below).
      if (dto.projectIds != undefined) {
        const invalid = dto.projectIds.filter((id) => !memberProjectIds.includes(id));
        if (invalid.length) {
          this.logger.warn(
            `User ${req.user.id} attempted to create an API key scoped to unauthorized project(s): ${invalid.join(', ')}`,
          );
          throw new ForbiddenException(`You are not a member of project(s): ${invalid.join(', ')}`);
        }
      } else {
        dto = { ...dto, projectIds: memberProjectIds };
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
