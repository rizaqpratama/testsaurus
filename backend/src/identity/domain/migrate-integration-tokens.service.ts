import { Injectable, OnModuleInit, Logger, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './user.entity';
import { IntegrationCredentialsCryptoService, IntegrationId } from '../../platform/public/integration-credentials-crypto.service';

@Injectable()
export class MigrateIntegrationTokensService implements OnModuleInit {
  private readonly logger = new Logger(MigrateIntegrationTokensService.name);

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.migratePlaintextTokens();
  }

  private static readonly TOKEN_COLUMNS: Array<{ field: keyof User; integration: IntegrationId }> = [
    { field: 'jiraToken', integration: 'jira' },
    { field: 'confluenceToken', integration: 'confluence' },
    { field: 'cucumberAccessToken', integration: 'cucumber' },
    { field: 'githubToken', integration: 'github' },
  ];

  private async migratePlaintextTokens(): Promise<void> {
    if (!this.integrationCrypto.isReady()) {
      const tokenCount = await this.userRepo
        .createQueryBuilder('u')
        .where('u.jiraToken IS NOT NULL')
        .orWhere('u.confluenceToken IS NOT NULL')
        .orWhere('u.cucumberAccessToken IS NOT NULL')
        .orWhere('u.githubToken IS NOT NULL')
        .getCount();
      if (tokenCount > 0) {
        throw new ServiceUnavailableException(
          'INTEGRATION_TOKENS_MASTER_KEY is required because integration tokens are present in the database',
        );
      }
      this.logger.warn('INTEGRATION_TOKENS_MASTER_KEY not set — no integration tokens found, booting with encryption disabled');
      return;
    }

    const users = await this.userRepo
      .createQueryBuilder('u')
      .addSelect([
        'u.jiraToken',
        'u.confluenceToken',
        'u.cucumberAccessToken',
        'u.githubToken',
      ])
      .getMany();

    let migratedColumns = 0;
    let migratedUsers = 0;
    for (const user of users) {
      let dirty = false;
      for (const { field, integration } of MigrateIntegrationTokensService.TOKEN_COLUMNS) {
        const value = user[field] as string | null;
        if (value && !this.integrationCrypto.isEncrypted(value)) {
          try {
            (user as any)[field] = this.integrationCrypto.encrypt(integration, value);
            dirty = true;
            migratedColumns++;
          } catch (err) {
            this.logger.error(
              `Failed to encrypt ${integration} token for user #${user.id}: ${err}`,
            );
          }
        }
      }
      if (dirty) {
        await this.userRepo.save(user);
        migratedUsers++;
      }
    }

    if (migratedColumns > 0) {
      this.logger.log(
        `Migrated ${migratedColumns} plaintext token column(s) to ciphertext across ${migratedUsers} user(s)`,
      );
    }
  }

}
