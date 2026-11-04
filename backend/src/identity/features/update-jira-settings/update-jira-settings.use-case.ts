import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { IntegrationCredentialsCryptoService } from '../../../platform/public/integration-credentials-crypto.service';
import { UpdateJiraSettingsDto } from './update-jira-settings.dto';

@Injectable()
export class UpdateJiraSettingsUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async execute(input: { userId: number; dto: UpdateJiraSettingsDto }): Promise<{ hasJiraToken: boolean }> {
    const { userId, dto } = input;

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    if (dto.jiraToken !== undefined) {
      const trimmed = dto.jiraToken?.trim();
      user.jiraToken = trimmed ? this.integrationCrypto.encrypt('jira', trimmed) : null;
    }

    await this.userRepo.save(user);
    await this.cache.del(`user:sub:${user.auth0Sub}`);

    return { hasJiraToken: !!user.jiraToken };
  }
}
