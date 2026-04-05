import { Module, Global } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../../users/user.entity';
import { UsersModule } from '../../users/users.module';
import { AuthGuard } from './auth.guard';
import { JwtStrategy } from './jwt.strategy';
import { SuperAdminGuard } from './super-admin.guard';
import { ProjectScopeGuard } from './project-scope.guard';

@Global()
@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    TypeOrmModule.forFeature([User]),
    UsersModule,
  ],
  providers: [
    JwtStrategy,
    { provide: APP_GUARD, useClass: AuthGuard },
    SuperAdminGuard,
    ProjectScopeGuard,
  ],
  exports: [SuperAdminGuard, ProjectScopeGuard, UsersModule],
})
export class GuardsModule {}
