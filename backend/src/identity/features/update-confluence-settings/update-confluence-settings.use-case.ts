import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { IntegrationCredentialsCryptoService } from '../../../platform/public/integration-credentials-crypto.service';
import { UpdateConfluenceSettingsDto } from './update-confluence-settings.dto';

@Injectable()
export class UpdateConfluenceSettingsUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async execute(input: { userId: number; dto: UpdateConfluenceSettingsDto }): Promise<{ hasConfluenceToken: boolean; confluenceBaseUrl: string | null; confluenceEmail: string | null }> {
    const { userId, dto } = input;

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    if (dto.confluenceToken !== undefined) {
      const trimmed = dto.confluenceToken?.trim();
      user.confluenceToken = trimmed ? this.integrationCrypto.encrypt('confluence', trimmed) : null;
    }
    if (dto.confluenceBaseUrl !== undefined) {
      user.confluenceBaseUrl = dto.confluenceBaseUrl?.trim() || null;
    }
    if (dto.confluenceEmail !== undefined) {
      user.confluenceEmail = dto.confluenceEmail?.trim() || null;
    }

    await this.userRepo.save(user);
    await this.cache.del(`user:sub:${user.auth0Sub}`);

    return { hasConfluenceToken: !!user.confluenceToken, confluenceBaseUrl: user.confluenceBaseUrl, confluenceEmail: user.confluenceEmail };
  }
}
