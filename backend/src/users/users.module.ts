import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity';
import { ProjectMember } from './project-member.entity';
import { ApiKey } from './api-key.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { ApiKeyService } from './api-key.service';
import { ApiKeyController } from './api-key.controller';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, ProjectMember, ApiKey])],
  controllers: [UsersController, ApiKeyController],
  providers: [UsersService, ApiKeyService, IntegrationCredentialsCryptoService],
  exports: [UsersService, ApiKeyService],
})
export class UsersModule {}
