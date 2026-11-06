import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SchedulerModule } from './scheduling/scheduler.module';
import { TypeOrmTransactionScopes } from './database/typeorm-transaction-scopes';
import { CredentialsCryptoService } from './public/credentials-crypto.service';
import { DATABASE_TRANSACTION_SCOPES } from './public/database-transaction-scopes';
import { IntegrationCredentialsCryptoService } from './public/integration-credentials-crypto.service';
import { SchedulerAdministrationFacade } from './public/scheduler-administration.facade';
import { SecretHashingService } from './public/secret-hashing.service';

@Global()
@Module({
  imports: [ConfigModule, SchedulerModule],
  providers: [SchedulerAdministrationFacade, { provide: DATABASE_TRANSACTION_SCOPES, useClass: TypeOrmTransactionScopes }, SecretHashingService, IntegrationCredentialsCryptoService, CredentialsCryptoService],
  exports: [SchedulerModule, SchedulerAdministrationFacade, DATABASE_TRANSACTION_SCOPES, SecretHashingService, IntegrationCredentialsCryptoService, CredentialsCryptoService],
})
export class PlatformModule {}
