import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from '../../domain/api-key.entity';
import { ApiKeyUsageTracker } from '../../domain/api-key-usage-tracker';
import { SecretHashingService } from '../../../platform/public/secret-hashing.service';
import { KEY_PREFIX } from '../../domain/api-key.constants';

@Injectable()
export class ValidateApiKeyUseCase {
  private readonly log = new Logger(ValidateApiKeyUseCase.name);
  constructor(@InjectRepository(ApiKey) private readonly apiKeyRepo: Repository<ApiKey>, private readonly usage: ApiKeyUsageTracker, private readonly hashing: SecretHashingService) {}
  async execute(input: { rawKey: string }) {
    const { rawKey } = input;
    if (!rawKey?.startsWith(KEY_PREFIX)) return null;

    const candidatePrefix = rawKey.substring(0, 16);

    const key = await this.apiKeyRepo
      .createQueryBuilder('apiKey')
      .addSelect('apiKey.keyHash')
      .leftJoinAndSelect('apiKey.user', 'user')
      .where('apiKey.keyPrefix = :candidatePrefix', { candidatePrefix })
      .getOne();
    if (!key) return null;

    if (!key.user) {
      this.log.warn(
        `API key ${key.id} resolved without linked user (prefix=${key.keyPrefix})`,
      );
      return null;
    }

    if (!key.keyHash) {
      this.log.warn(
        `API key ${key.id} resolved without keyHash selected (prefix=${key.keyPrefix})`,
      );
      return null;
    }

    if (key.expiresAt && key.expiresAt < new Date()) return null;

    const valid = await this.hashing.compare(rawKey, key.keyHash);
    if (!valid) return null;

    this.usage.markUsed(key.id);
    return key;
    }
}
