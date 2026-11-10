import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { ApiKey } from '../../domain/api-key.entity';
import { SecretHashingService } from '../../../platform/public/secret-hashing.service';
import { apiKeyResponse, ApiKeyResponseDto } from '../../domain/api-key-response.dto';
import { KEY_PREFIX, DEFAULT_SCOPES } from '../../domain/api-key.constants';
import { CreateApiKeyDto } from './create-api-key.dto';

@Injectable()
export class ApiKeyIssuer {
  constructor(@InjectRepository(ApiKey) private readonly apiKeyRepo: Repository<ApiKey>, private readonly hashing: SecretHashingService) {}
  async generate(userId: number, dto: CreateApiKeyDto): Promise<{ plainKey: string; key: ApiKeyResponseDto }> {
    const rawKey = `${KEY_PREFIX}${randomBytes(16).toString('hex')}`;
    const keyHash = await this.hashing.hash(rawKey);
    const keyPrefix = rawKey.substring(0, 16);
    const scopes = dto.scopes?.length ? dto.scopes : DEFAULT_SCOPES;
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 86_400_000)
      : null;
    const projectIds =
      dto.projectIds !== undefined ? dto.projectIds : null;

    const saved = await this.apiKeyRepo.save(
      this.apiKeyRepo.create({
        keyHash,
        keyPrefix,
        name: dto.name,
        userId,
        scopes,
        projectIds,
        expiresAt,
      }),
    );

    return { plainKey: rawKey, key: apiKeyResponse(saved) };
  }
}
