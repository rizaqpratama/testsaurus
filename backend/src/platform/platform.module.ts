import { CacheModule } from '@nestjs/cache-manager';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { SchedulerModule } from './scheduling/scheduler.module';
import { TypeOrmTransactionScopes } from './database/typeorm-transaction-scopes';
import { HealthController } from './http/health.controller';
import { CredentialsCryptoService } from './public/credentials-crypto.service';
import { DATABASE_TRANSACTION_SCOPES } from './public/database-transaction-scopes';
import { IntegrationCredentialsCryptoService } from './public/integration-credentials-crypto.service';
import { QaReportsStorageModule } from './public/qa-reports-storage.module';
import { SchedulerAdministrationFacade } from './public/scheduler-administration.facade';
import { SecretHashingService } from './public/secret-hashing.service';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CacheModule.register({ isGlobal: true }),
    DatabaseModule,
    SchedulerModule,
    QaReportsStorageModule,
  ],
  controllers: [HealthController],
  providers: [SchedulerAdministrationFacade, { provide: DATABASE_TRANSACTION_SCOPES, useClass: TypeOrmTransactionScopes }, SecretHashingService, IntegrationCredentialsCryptoService, CredentialsCryptoService],
  exports: [SchedulerAdministrationFacade, DATABASE_TRANSACTION_SCOPES, SecretHashingService, IntegrationCredentialsCryptoService, CredentialsCryptoService],
})
export class PlatformModule {}
