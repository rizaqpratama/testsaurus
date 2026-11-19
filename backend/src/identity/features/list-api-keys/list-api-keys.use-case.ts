import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from '../../domain/api-key.entity';
import { apiKeyResponse } from '../../domain/api-key-response.dto';

@Injectable()
export class ListApiKeysUseCase {
  private readonly log = new Logger(ListApiKeysUseCase.name);
  constructor(@InjectRepository(ApiKey) private readonly apiKeyRepo: Repository<ApiKey>) {}
  async execute(input: { userId: number }) {
    const { userId } = input;
    const keys = await this.apiKeyRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      select: [
        'id',
        'keyPrefix',
        'name',
        'scopes',
        'projectIds',
        'expiresAt',
        'lastUsedAt',
        'createdAt',
      ],
    });
    return keys.map((k) => apiKeyResponse(k));
    }
}
