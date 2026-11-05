import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { IntegrationCredentialsCryptoService } from '../../../platform/public/integration-credentials-crypto.service';
import { UpdateCucumberSettingsDto } from './update-cucumber-settings.dto';

@Injectable()
export class UpdateCucumberSettingsUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async execute(input: { userId: number; dto: UpdateCucumberSettingsDto }): Promise<{ hasCucumberCredentials: boolean }> {
    const { userId, dto } = input;

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    if (dto.cucumberAccessToken !== undefined) {
      const trimmed = dto.cucumberAccessToken?.trim();
      user.cucumberAccessToken = trimmed ? this.integrationCrypto.encrypt('cucumber', trimmed) : null;
    }
    if (dto.cucumberClientId !== undefined) {
      user.cucumberClientId = dto.cucumberClientId?.trim() || null;
    }
    if (dto.cucumberUid !== undefined) {
      user.cucumberUid = dto.cucumberUid?.trim() || null;
    }

    await this.userRepo.save(user);
    await this.cache.del(`user:sub:${user.auth0Sub}`);

    return { hasCucumberCredentials: !!(user.cucumberAccessToken && user.cucumberClientId && user.cucumberUid) };
  }
}
