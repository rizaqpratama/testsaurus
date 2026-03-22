import { Module, Global } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../../users/user.entity';
import { AuthGuard } from './auth.guard';
import { SuperAdminGuard } from './super-admin.guard';
import { ProjectScopeGuard } from './project-scope.guard';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([User])],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    SuperAdminGuard,
    ProjectScopeGuard,
  ],
  exports: [SuperAdminGuard, ProjectScopeGuard],
})
export class GuardsModule {}
