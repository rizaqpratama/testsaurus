import { SecretHashingService } from './public/secret-hashing.service';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { IntegrationCredentialsCryptoService } from './public/integration-credentials-crypto.service';
import { CredentialsCryptoService } from './public/credentials-crypto.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [SecretHashingService, IntegrationCredentialsCryptoService, CredentialsCryptoService],
  exports: [SecretHashingService, IntegrationCredentialsCryptoService, CredentialsCryptoService],
})
export class PlatformModule {}
