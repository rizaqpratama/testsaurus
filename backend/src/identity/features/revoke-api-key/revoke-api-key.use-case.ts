import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from '../../domain/api-key.entity';
import { ApiKeyUsageTracker } from '../../domain/api-key-usage-tracker';

@Injectable()
export class RevokeApiKeyUseCase {
  private readonly log = new Logger(RevokeApiKeyUseCase.name);
  constructor(@InjectRepository(ApiKey) private readonly apiKeyRepo: Repository<ApiKey>, private readonly usage: ApiKeyUsageTracker) {}
  async execute(input: { id: number; userId: number }) {
    const { id, userId } = input;
    const key = await this.apiKeyRepo.findOne({ where: { id, userId } });
    if (!key) throw new NotFoundException('API key not found');
    await this.apiKeyRepo.remove(key);
    this.usage.forget(id);
    }
}
