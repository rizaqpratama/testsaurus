import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlatformModule } from '../platform/platform.module';
import { AutomationHealthAuditReader } from './adapters/automation-health-audit.reader';
import { AuditLog } from './domain/audit-log.entity';
import { AuditLogService } from './domain/audit-log.service';
import { JwtStrategy } from './adapters/auth0/jwt.strategy';
import { ApiKeyUsageTracker } from './domain/api-key-usage-tracker';
import { ApiKey } from './domain/api-key.entity';
import { MigrateIntegrationTokensService } from './domain/migrate-integration-tokens.service';
import { ProjectMember } from './domain/project-member.entity';
import { Role } from './domain/role.entity';
import { SeedRolesService } from './domain/seed-roles.service';
import { SystemModelCredentials } from './domain/system-model-credentials';
import { User } from './domain/user.entity';
import { AddProjectMemberController } from './features/add-project-member/add-project-member.controller';
import { AddProjectMemberUseCase } from './features/add-project-member/add-project-member.use-case';
import { ClearProjectMembersUseCase } from './features/clear-project-members/clear-project-members.use-case';
import { ApiKeyIssuer } from './features/create-api-key/api-key-issuer';
import { CreateApiKeyController } from './features/create-api-key/create-api-key.controller';
import { CreateApiKeyUseCase } from './features/create-api-key/create-api-key.use-case';
import { CreateGlobalSchedulesController } from './features/create-global-schedules/create-global-schedules.controller';
import { CreateGlobalSchedulesUseCase } from './features/create-global-schedules/create-global-schedules.use-case';
import { CreateProjectSchedulesController } from './features/create-project-schedules/create-project-schedules.controller';
import { CreateProjectSchedulesUseCase } from './features/create-project-schedules/create-project-schedules.use-case';
import { CreateRoleController } from './features/create-role/create-role.controller';
import { CreateRoleUseCase } from './features/create-role/create-role.use-case';
import { DeleteRoleController } from './features/delete-role/delete-role.controller';
import { DeleteRoleUseCase } from './features/delete-role/delete-role.use-case';
import { ExportProjectMembersUseCase } from './features/export-project-members/export-project-members.use-case';
import { FindIdentityActorUseCase } from './features/find-identity-actor/find-identity-actor.use-case';
import { FindUserBySubUseCase } from './features/find-user-by-sub/find-user-by-sub.use-case';
import { GetAuditActorsUseCase } from './features/get-audit-actors/get-audit-actors.use-case';
import { GetAuditLogActorsController } from './features/get-audit-log-actors/get-audit-log-actors.controller';
import { GetAuditLogActorsUseCase } from './features/get-audit-log-actors/get-audit-log-actors.use-case';
import { GetEffectiveScopesController } from './features/get-effective-scopes/get-effective-scopes.controller';
import { GetEffectiveScopesUseCase } from './features/get-effective-scopes/get-effective-scopes.use-case';
import { GetMemberProjectIdsUseCase } from './features/get-member-project-ids/get-member-project-ids.use-case';
import { GetProjectRolesController } from './features/get-project-roles/get-project-roles.controller';
import { GetProjectRolesUseCase } from './features/get-project-roles/get-project-roles.use-case';
import { GetRoleController } from './features/get-role/get-role.controller';
import { GetRoleUseCase } from './features/get-role/get-role.use-case';
import { GetRolesByIdsUseCase } from './features/get-roles-by-ids/get-roles-by-ids.use-case';
import { GetUserProfileController } from './features/get-user-profile/get-user-profile.controller';
import { GetUserProfileUseCase } from './features/get-user-profile/get-user-profile.use-case';
import { ListApiKeysController } from './features/list-api-keys/list-api-keys.controller';
import { ListAuditLogsController } from './features/list-audit-logs/audit-log.controller';
import { ListAuditLogsUseCase } from './features/list-audit-logs/list-audit-logs.use-case';
import { ListApiKeysUseCase } from './features/list-api-keys/list-api-keys.use-case';
import { ListDirectoryUsersUseCase } from './features/list-directory-users/list-directory-users.use-case';
import { ListGlobalScheduleExecutionsController } from './features/list-global-schedule-executions/list-global-schedule-executions.controller';
import { ListGlobalScheduleExecutionsUseCase } from './features/list-global-schedule-executions/list-global-schedule-executions.use-case';
import { ListGlobalSchedulesController } from './features/list-global-schedules/list-global-schedules.controller';
import { ListGlobalSchedulesUseCase } from './features/list-global-schedules/list-global-schedules.use-case';
import { ListIdentityRoleNamesUseCase } from './features/list-identity-role-names/list-identity-role-names.use-case';
import { ListProjectMembersController } from './features/list-project-members/list-project-members.controller';
import { ListProjectMembersUseCase } from './features/list-project-members/list-project-members.use-case';
import { ListProjectScheduleExecutionsController } from './features/list-project-schedule-executions/list-project-schedule-executions.controller';
import { ListProjectScheduleExecutionsUseCase } from './features/list-project-schedule-executions/list-project-schedule-executions.use-case';
import { ListProjectSchedulesController } from './features/list-project-schedules/list-project-schedules.controller';
import { ListProjectSchedulesUseCase } from './features/list-project-schedules/list-project-schedules.use-case';
import { ListRolesController } from './features/list-roles/list-roles.controller';
import { ListRolesUseCase } from './features/list-roles/list-roles.use-case';
import { ListUsersController } from './features/list-users/list-users.controller';
import { ListUsersUseCase } from './features/list-users/list-users.use-case';
import { RemoveGlobalSchedulesController } from './features/remove-global-schedules/remove-global-schedules.controller';
import { RemoveGlobalSchedulesUseCase } from './features/remove-global-schedules/remove-global-schedules.use-case';
import { RemoveProjectMemberController } from './features/remove-project-member/remove-project-member.controller';
import { RemoveProjectMemberUseCase } from './features/remove-project-member/remove-project-member.use-case';
import { RemoveProjectSchedulesController } from './features/remove-project-schedules/remove-project-schedules.controller';
import { RemoveProjectSchedulesUseCase } from './features/remove-project-schedules/remove-project-schedules.use-case';
import { ResolveChatCredentialsUseCase } from './features/resolve-chat-credentials/resolve-chat-credentials.use-case';
import { ResolveConfluenceCredentialsUseCase } from './features/resolve-confluence-credentials/resolve-confluence-credentials.use-case';
import { ResolveCucumberCredentialsUseCase } from './features/resolve-cucumber-credentials/resolve-cucumber-credentials.use-case';
import { ResolveGithubTokenUseCase } from './features/resolve-github-token/resolve-github-token.use-case';
import { ResolveJiraCredentialsUseCase } from './features/resolve-jira-credentials/resolve-jira-credentials.use-case';
import { ResolveModelDiscoveryCredentialsUseCase } from './features/resolve-model-discovery-credentials/resolve-model-discovery-credentials.use-case';
import { RestoreProjectMembersUseCase } from './features/restore-project-members/restore-project-members.use-case';
import { RevokeApiKeyController } from './features/revoke-api-key/revoke-api-key.controller';
import { RevokeApiKeyUseCase } from './features/revoke-api-key/revoke-api-key.use-case';
import { SealModelCredentialsUseCase } from './features/seal-model-credentials/seal-model-credentials.use-case';
import { SyncUserController } from './features/sync-user/sync-user.controller';
import { SyncUserUseCase } from './features/sync-user/sync-user.use-case';
import { TriggerGlobalSchedulesController } from './features/trigger-global-schedules/trigger-global-schedules.controller';
import { TriggerGlobalSchedulesUseCase } from './features/trigger-global-schedules/trigger-global-schedules.use-case';
import { TriggerProjectSchedulesController } from './features/trigger-project-schedules/trigger-project-schedules.controller';
import { TriggerProjectSchedulesUseCase } from './features/trigger-project-schedules/trigger-project-schedules.use-case';
import { UpdateConfluenceSettingsController } from './features/update-confluence-settings/update-confluence-settings.controller';
import { UpdateConfluenceSettingsUseCase } from './features/update-confluence-settings/update-confluence-settings.use-case';
import { UpdateCucumberSettingsController } from './features/update-cucumber-settings/update-cucumber-settings.controller';
import { UpdateCucumberSettingsUseCase } from './features/update-cucumber-settings/update-cucumber-settings.use-case';
import { UpdateGithubSettingsController } from './features/update-github-settings/update-github-settings.controller';
import { UpdateGithubSettingsUseCase } from './features/update-github-settings/update-github-settings.use-case';
import { UpdateGlobalSchedulesController } from './features/update-global-schedules/update-global-schedules.controller';
import { UpdateGlobalSchedulesUseCase } from './features/update-global-schedules/update-global-schedules.use-case';
import { UpdateJiraSettingsController } from './features/update-jira-settings/update-jira-settings.controller';
import { UpdateJiraSettingsUseCase } from './features/update-jira-settings/update-jira-settings.use-case';
import { UpdateMemberRolesController } from './features/update-member-roles/update-member-roles.controller';
import { UpdateMemberRolesUseCase } from './features/update-member-roles/update-member-roles.use-case';
import { UpdateProjectSchedulesController } from './features/update-project-schedules/update-project-schedules.controller';
import { UpdateProjectSchedulesUseCase } from './features/update-project-schedules/update-project-schedules.use-case';
import { UpdateRoleController } from './features/update-role/update-role.controller';
import { UpdateRoleUseCase } from './features/update-role/update-role.use-case';
import { UpdateSuperAdminController } from './features/update-super-admin/update-super-admin.controller';
import { UpdateSuperAdminUseCase } from './features/update-super-admin/update-super-admin.use-case';
import { ValidateApiKeyUseCase } from './features/validate-api-key/validate-api-key.use-case';
import { ApiKeyGuard } from './public/api-key.guard';
import { AuthGuard } from './public/auth.guard';
import { GoogleChatCredentialsFacade } from './public/google-chat-credentials.facade';
import { IdentityAuditActorsFacade } from './public/identity-audit-actors.facade';
import { IdentityAuditActivityFacade } from './public/identity-audit-activity.facade';
import { IdentityAuditFacade } from './public/identity-audit.facade';
import { IdentityDirectoryFacade } from './public/identity-directory.facade';
import { IdentityFacade } from './public/identity.facade';
import { ModelCredentialsFacade } from './public/model-credentials.facade';
import { ProjectOwnershipRegistry } from './public/project-ownership.registry';
import { ProjectScopeGuard } from './public/project-scope.guard';
import { SuperAdminGuard } from './public/super-admin.guard';
import { SystemIntegrationCredentialsFacade } from './public/system-integration-credentials.facade';

@Global()
@Module({
  imports: [ ConfigModule, PassportModule.register({ defaultStrategy: 'jwt' }), PlatformModule, TypeOrmModule.forFeature([Role, User, ProjectMember, ApiKey, AuditLog])],
  controllers: [
    ListAuditLogsController, GetAuditLogActorsController,
    ListGlobalSchedulesController, CreateGlobalSchedulesController, UpdateGlobalSchedulesController, RemoveGlobalSchedulesController, TriggerGlobalSchedulesController, ListGlobalScheduleExecutionsController, ListProjectSchedulesController, CreateProjectSchedulesController, UpdateProjectSchedulesController, RemoveProjectSchedulesController, TriggerProjectSchedulesController, ListProjectScheduleExecutionsController,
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
    AuditLogService, IdentityAuditFacade, AutomationHealthAuditReader, IdentityAuditActivityFacade, ListAuditLogsUseCase, GetAuditLogActorsUseCase,
    IdentityAuditActorsFacade, GetAuditActorsUseCase,
    ListGlobalSchedulesUseCase, CreateGlobalSchedulesUseCase, UpdateGlobalSchedulesUseCase, RemoveGlobalSchedulesUseCase, TriggerGlobalSchedulesUseCase, ListGlobalScheduleExecutionsUseCase, ListProjectSchedulesUseCase, CreateProjectSchedulesUseCase, UpdateProjectSchedulesUseCase, RemoveProjectSchedulesUseCase, TriggerProjectSchedulesUseCase, ListProjectScheduleExecutionsUseCase,
    IdentityDirectoryFacade, ListDirectoryUsersUseCase, ListIdentityRoleNamesUseCase, ExportProjectMembersUseCase, ClearProjectMembersUseCase, RestoreProjectMembersUseCase,
    SystemIntegrationCredentialsFacade,
    GoogleChatCredentialsFacade,
    ModelCredentialsFacade, SystemModelCredentials, SealModelCredentialsUseCase, ResolveChatCredentialsUseCase, ResolveModelDiscoveryCredentialsUseCase,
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
    IdentityAuditFacade, IdentityAuditActivityFacade,
    IdentityAuditActorsFacade,
    IdentityDirectoryFacade,
    SystemIntegrationCredentialsFacade,
    GoogleChatCredentialsFacade,
    ModelCredentialsFacade,
    SuperAdminGuard,
    ProjectScopeGuard,
    ProjectOwnershipRegistry,
    IdentityFacade,
  ],
})
export class IdentityModule {}
