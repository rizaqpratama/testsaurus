import { ApiKeyUsageTracker } from './domain/api-key-usage-tracker';
import { ApiKeyIssuer } from './features/create-api-key/api-key-issuer';
import { CreateApiKeyUseCase } from './features/create-api-key/create-api-key.use-case';
import { CreateApiKeyController } from './features/create-api-key/create-api-key.controller';
import { ListApiKeysUseCase } from './features/list-api-keys/list-api-keys.use-case';
import { ListApiKeysController } from './features/list-api-keys/list-api-keys.controller';
import { RevokeApiKeyUseCase } from './features/revoke-api-key/revoke-api-key.use-case';
import { RevokeApiKeyController } from './features/revoke-api-key/revoke-api-key.controller';
import { ValidateApiKeyUseCase } from './features/validate-api-key/validate-api-key.use-case';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './adapters/auth0/jwt.strategy';
import { ApiKeyGuard } from './public/api-key.guard';
import { AuthGuard } from './public/auth.guard';
import { SuperAdminGuard } from './public/super-admin.guard';
import { ProjectScopeGuard } from './public/project-scope.guard';
import { PlatformModule } from '../platform/platform.module';
import { User } from './domain/user.entity';
import { ProjectMember } from './domain/project-member.entity';
import { ApiKey } from './domain/api-key.entity';
import { IdentityFacade } from './public/identity.facade';
import { MigrateIntegrationTokensService } from './domain/migrate-integration-tokens.service';
import { SyncUserUseCase } from './features/sync-user/sync-user.use-case';
import { FindUserBySubUseCase } from './features/find-user-by-sub/find-user-by-sub.use-case';
import { ListUsersUseCase } from './features/list-users/list-users.use-case';
import { UpdateSuperAdminUseCase } from './features/update-super-admin/update-super-admin.use-case';
import { ListProjectMembersUseCase } from './features/list-project-members/list-project-members.use-case';
import { AddProjectMemberUseCase } from './features/add-project-member/add-project-member.use-case';
import { UpdateMemberRolesUseCase } from './features/update-member-roles/update-member-roles.use-case';
import { RemoveProjectMemberUseCase } from './features/remove-project-member/remove-project-member.use-case';
import { GetUserProfileUseCase } from './features/get-user-profile/get-user-profile.use-case';
import { UpdateJiraSettingsUseCase } from './features/update-jira-settings/update-jira-settings.use-case';
import { UpdateConfluenceSettingsUseCase } from './features/update-confluence-settings/update-confluence-settings.use-case';
import { UpdateCucumberSettingsUseCase } from './features/update-cucumber-settings/update-cucumber-settings.use-case';
import { UpdateGithubSettingsUseCase } from './features/update-github-settings/update-github-settings.use-case';
import { ResolveJiraCredentialsUseCase } from './features/resolve-jira-credentials/resolve-jira-credentials.use-case';
import { ResolveConfluenceCredentialsUseCase } from './features/resolve-confluence-credentials/resolve-confluence-credentials.use-case';
import { ResolveCucumberCredentialsUseCase } from './features/resolve-cucumber-credentials/resolve-cucumber-credentials.use-case';
import { ResolveGithubTokenUseCase } from './features/resolve-github-token/resolve-github-token.use-case';
import { FindIdentityActorUseCase } from './features/find-identity-actor/find-identity-actor.use-case';
import { GetProjectRolesUseCase } from './features/get-project-roles/get-project-roles.use-case';
import { GetMemberProjectIdsUseCase } from './features/get-member-project-ids/get-member-project-ids.use-case';
import { GetEffectiveScopesUseCase } from './features/get-effective-scopes/get-effective-scopes.use-case';
import { SyncUserController } from './features/sync-user/sync-user.controller';
import { ListUsersController } from './features/list-users/list-users.controller';
import { UpdateSuperAdminController } from './features/update-super-admin/update-super-admin.controller';
import { GetUserProfileController } from './features/get-user-profile/get-user-profile.controller';
import { GetEffectiveScopesController } from './features/get-effective-scopes/get-effective-scopes.controller';
import { UpdateJiraSettingsController } from './features/update-jira-settings/update-jira-settings.controller';
import { UpdateConfluenceSettingsController } from './features/update-confluence-settings/update-confluence-settings.controller';
import { UpdateCucumberSettingsController } from './features/update-cucumber-settings/update-cucumber-settings.controller';
import { UpdateGithubSettingsController } from './features/update-github-settings/update-github-settings.controller';
import { GetProjectRolesController } from './features/get-project-roles/get-project-roles.controller';
import { ListProjectMembersController } from './features/list-project-members/list-project-members.controller';
import { AddProjectMemberController } from './features/add-project-member/add-project-member.controller';
import { UpdateMemberRolesController } from './features/update-member-roles/update-member-roles.controller';
import { RemoveProjectMemberController } from './features/remove-project-member/remove-project-member.controller';
import { ProjectOwnershipRegistry } from './public/project-ownership.registry';
import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from './domain/role.entity';
import { SeedRolesService } from './domain/seed-roles.service';
import { ListRolesUseCase } from './features/list-roles/list-roles.use-case';
import { ListRolesController } from './features/list-roles/list-roles.controller';
import { GetRoleUseCase } from './features/get-role/get-role.use-case';
import { GetRoleController } from './features/get-role/get-role.controller';
import { GetRolesByIdsUseCase } from './features/get-roles-by-ids/get-roles-by-ids.use-case';
import { CreateRoleUseCase } from './features/create-role/create-role.use-case';
import { CreateRoleController } from './features/create-role/create-role.controller';
import { UpdateRoleUseCase } from './features/update-role/update-role.use-case';
import { UpdateRoleController } from './features/update-role/update-role.controller';
import { DeleteRoleUseCase } from './features/delete-role/delete-role.use-case';
import { DeleteRoleController } from './features/delete-role/delete-role.controller';

@Global()
@Module({
  imports: [ConfigModule, PassportModule.register({ defaultStrategy: 'jwt' }), PlatformModule, TypeOrmModule.forFeature([Role, User, ProjectMember, ApiKey])],
  controllers: [
    CreateApiKeyController, ListApiKeysController, RevokeApiKeyController,
    SyncUserController,
    ListUsersController,
    UpdateSuperAdminController,
    GetUserProfileController,
    GetEffectiveScopesController,
    UpdateJiraSettingsController,
    UpdateConfluenceSettingsController,
    UpdateCucumberSettingsController,
    UpdateGithubSettingsController,
    GetProjectRolesController,
    ListProjectMembersController,
    AddProjectMemberController,
    UpdateMemberRolesController,
    RemoveProjectMemberController,
    ListRolesController,
    GetRoleController,
    CreateRoleController,
    UpdateRoleController,
    DeleteRoleController,
  ],
  providers: [
    ApiKeyUsageTracker, ApiKeyIssuer, CreateApiKeyUseCase, ListApiKeysUseCase, RevokeApiKeyUseCase, ValidateApiKeyUseCase,
    JwtStrategy,
    { provide: APP_GUARD, useClass: ApiKeyGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    SuperAdminGuard,
    ProjectScopeGuard,
    IdentityFacade,
    MigrateIntegrationTokensService,
    SyncUserUseCase,
    FindUserBySubUseCase,
    ListUsersUseCase,
    UpdateSuperAdminUseCase,
    ListProjectMembersUseCase,
    AddProjectMemberUseCase,
    UpdateMemberRolesUseCase,
    RemoveProjectMemberUseCase,
    GetUserProfileUseCase,
    UpdateJiraSettingsUseCase,
    UpdateConfluenceSettingsUseCase,
    UpdateCucumberSettingsUseCase,
    UpdateGithubSettingsUseCase,
    ResolveJiraCredentialsUseCase,
    ResolveConfluenceCredentialsUseCase,
    ResolveCucumberCredentialsUseCase,
    ResolveGithubTokenUseCase,
    FindIdentityActorUseCase,
    GetProjectRolesUseCase,
    GetMemberProjectIdsUseCase,
    GetEffectiveScopesUseCase,
    ProjectOwnershipRegistry,
    SeedRolesService,
    ListRolesUseCase,
    GetRoleUseCase,
    GetRolesByIdsUseCase,
    CreateRoleUseCase,
    UpdateRoleUseCase,
    DeleteRoleUseCase,
  ],
  exports: [
    SuperAdminGuard,
    ProjectScopeGuard,
    ProjectOwnershipRegistry,
    IdentityFacade,
  ],
})
export class IdentityModule {}
