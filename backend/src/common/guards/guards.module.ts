import { Module, Global } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../../users/user.entity';
import { ApiKey } from '../../users/api-key.entity';
import { UsersModule } from '../../users/users.module';
import { AuthGuard } from './auth.guard';
import { JwtStrategy } from './jwt.strategy';
import { ApiKeyGuard } from './api-key.guard';
import { SuperAdminGuard } from './super-admin.guard';
import { ProjectScopeGuard } from './project-scope.guard';
import { ApiKeyService } from '../../users/api-key.service';

@Global()
@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    TypeOrmModule.forFeature([User, ApiKey]),
    UsersModule,
  ],
  providers: [
    JwtStrategy,
    // ApiKeyGuard runs first — if X-API-Key is valid it sets req.apiKeyAuth=true
    { provide: APP_GUARD, useClass: ApiKeyGuard },
    // AuthGuard skips JWT validation when req.apiKeyAuth is already true
    { provide: APP_GUARD, useClass: AuthGuard },
    SuperAdminGuard,
    ProjectScopeGuard,
    ApiKeyService,
  ],
  exports: [SuperAdminGuard, ProjectScopeGuard, ApiKeyService, UsersModule],
})
export class GuardsModule {}
