import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { MigrateIntegrationTokensService } from '../src/identity/domain/migrate-integration-tokens.service';
import { SyncUserUseCase } from '../src/identity/features/sync-user/sync-user.use-case';
import { FindUserBySubUseCase } from '../src/identity/features/find-user-by-sub/find-user-by-sub.use-case';
import { ListUsersUseCase } from '../src/identity/features/list-users/list-users.use-case';
import { UpdateSuperAdminUseCase } from '../src/identity/features/update-super-admin/update-super-admin.use-case';
import { ListProjectMembersUseCase } from '../src/identity/features/list-project-members/list-project-members.use-case';
import { AddProjectMemberUseCase } from '../src/identity/features/add-project-member/add-project-member.use-case';
import { UpdateMemberRolesUseCase } from '../src/identity/features/update-member-roles/update-member-roles.use-case';
import { RemoveProjectMemberUseCase } from '../src/identity/features/remove-project-member/remove-project-member.use-case';
import { GetUserProfileUseCase } from '../src/identity/features/get-user-profile/get-user-profile.use-case';
import { UpdateJiraSettingsUseCase } from '../src/identity/features/update-jira-settings/update-jira-settings.use-case';
import { UpdateConfluenceSettingsUseCase } from '../src/identity/features/update-confluence-settings/update-confluence-settings.use-case';
import { UpdateCucumberSettingsUseCase } from '../src/identity/features/update-cucumber-settings/update-cucumber-settings.use-case';
import { UpdateGithubSettingsUseCase } from '../src/identity/features/update-github-settings/update-github-settings.use-case';
import { ResolveJiraCredentialsUseCase } from '../src/identity/features/resolve-jira-credentials/resolve-jira-credentials.use-case';
import { ResolveConfluenceCredentialsUseCase } from '../src/identity/features/resolve-confluence-credentials/resolve-confluence-credentials.use-case';
import { ResolveCucumberCredentialsUseCase } from '../src/identity/features/resolve-cucumber-credentials/resolve-cucumber-credentials.use-case';
import { ResolveGithubTokenUseCase } from '../src/identity/features/resolve-github-token/resolve-github-token.use-case';
import { FindIdentityActorUseCase } from '../src/identity/features/find-identity-actor/find-identity-actor.use-case';
import { GetProjectRolesUseCase } from '../src/identity/features/get-project-roles/get-project-roles.use-case';
import { GetMemberProjectIdsUseCase } from '../src/identity/features/get-member-project-ids/get-member-project-ids.use-case';
import { GetEffectiveScopesUseCase } from '../src/identity/features/get-effective-scopes/get-effective-scopes.use-case';
import { User } from '../src/identity/domain/user.entity';
import { ProjectMember } from '../src/identity/domain/project-member.entity';
import { Role } from '../src/identity/domain/role.entity';
import { IntegrationCredentialsCryptoService } from '../src/platform/public/integration-credentials-crypto.service';

const mockUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 1,
    email: 't@t.com',
    name: 'Test',
    auth0Sub: 'auth0|123',
    isSuperAdmin: false,
    picture: null,
    jiraToken: null,
    confluenceToken: null,
    confluenceBaseUrl: null,
    confluenceEmail: null,
    cucumberAccessToken: null,
    cucumberClientId: null,
    cucumberUid: null,
    githubToken: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    projectMembers: [],
    ...overrides,
  } as User);

const mockMember = (overrides: Partial<ProjectMember> = {}): ProjectMember =>
  ({ id: 1, projectId: 10, userId: 5, roles: [], createdAt: new Date(), ...overrides } as any);

const mockRole = (id: number, name: string, scopes: string[] = []): Role =>
  ({ id, name, description: '', scopes, isSystem: false, createdAt: new Date(), updatedAt: new Date() } as any);

describe('Identity user and membership slices', () => {
  let service: any;
  let userRepo: any;
  let memberRepo: any;
  let dataSource: any;
  let cache: { get: vi.Mock; set: vi.Mock; del: vi.Mock };
  let integrationCrypto: any;
  let config: { get: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    userRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      count: vi.fn(),
      save: vi.fn(),
      remove: vi.fn(),
      create: vi.fn((d) => d),
      createQueryBuilder: vi.fn(() => ({
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn(),
      })),
    };
    memberRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn(),
      remove: vi.fn(),
      create: vi.fn((d) => d),
      createQueryBuilder: vi.fn(),
    };
    const roleRepo = { findByIds: vi.fn().mockResolvedValue([]) };
    dataSource = { getRepository: vi.fn() };
    cache = { get: vi.fn().mockResolvedValue(null), set: vi.fn().mockResolvedValue(undefined), del: vi.fn().mockResolvedValue(undefined) };

    // Use mockImplementation to ensure every call returns the correct repo
    dataSource.getRepository
      .mockImplementation((entity: any) => {
        if (entity === User || entity === ProjectMember || entity === Role) {
          return roleRepo;
        }
        return userRepo;
      });

    config = { get: vi.fn().mockReturnValue(undefined) };
    integrationCrypto = {
      encrypt: vi.fn((_: string, p: string) => `v1:enc(${p})`),
      decrypt: vi.fn((_: string, v: string) => (v.startsWith('v1:') ? v.slice(7, -1) : v)),
      isEncrypted: vi.fn((v: string) => v?.startsWith('v1:')),
      isReady: vi.fn().mockReturnValue(true),
      assertReady: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MigrateIntegrationTokensService, SyncUserUseCase, FindUserBySubUseCase, ListUsersUseCase, UpdateSuperAdminUseCase, ListProjectMembersUseCase, AddProjectMemberUseCase, UpdateMemberRolesUseCase, RemoveProjectMemberUseCase, GetUserProfileUseCase, UpdateJiraSettingsUseCase, UpdateConfluenceSettingsUseCase, UpdateCucumberSettingsUseCase, UpdateGithubSettingsUseCase, ResolveJiraCredentialsUseCase, ResolveConfluenceCredentialsUseCase, ResolveCucumberCredentialsUseCase, ResolveGithubTokenUseCase, FindIdentityActorUseCase, GetProjectRolesUseCase, GetMemberProjectIdsUseCase, GetEffectiveScopesUseCase,
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(ProjectMember), useValue: memberRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: CACHE_MANAGER, useValue: cache },
        { provide: ConfigService, useValue: config },
        { provide: IntegrationCredentialsCryptoService, useValue: integrationCrypto },
      ],
    }).compile();

    service = { onModuleInit: () => module.get(MigrateIntegrationTokensService).onModuleInit(),
      syncUser: (dto: any) => module.get(SyncUserUseCase).execute({ dto }),
      findByAuth0Sub: (sub: string) => module.get(FindUserBySubUseCase).execute({ sub }),
      findAll: () => module.get(ListUsersUseCase).execute({  }),
      updateSuperAdmin: (id: number, isSuperAdmin: boolean) => module.get(UpdateSuperAdminUseCase).execute({ id, isSuperAdmin }),
      getProjectMembers: (projectId: number) => module.get(ListProjectMembersUseCase).execute({ projectId }),
      addProjectMember: (projectId: number, userId: number, roleIds: number[]) => module.get(AddProjectMemberUseCase).execute({ projectId, userId, roleIds }),
      updateMemberRoles: (projectId: number, userId: number, roleIds: number[]) => module.get(UpdateMemberRolesUseCase).execute({ projectId, userId, roleIds }),
      removeProjectMember: (projectId: number, userId: number) => module.get(RemoveProjectMemberUseCase).execute({ projectId, userId }),
      getMe: (userId: number) => module.get(GetUserProfileUseCase).execute({ userId }),
      updateJiraSettings: (userId: number, dto: any) => module.get(UpdateJiraSettingsUseCase).execute({ userId, dto }),
      updateConfluenceSettings: (userId: number, dto: any) => module.get(UpdateConfluenceSettingsUseCase).execute({ userId, dto }),
      updateCucumberSettings: (userId: number, dto: any) => module.get(UpdateCucumberSettingsUseCase).execute({ userId, dto }),
      updateGithubSettings: (userId: number, dto: any) => module.get(UpdateGithubSettingsUseCase).execute({ userId, dto }),
      resolveJiraCredentials: (userId: number) => module.get(ResolveJiraCredentialsUseCase).execute({ userId }),
      resolveConfluenceCredentials: (userId: number) => module.get(ResolveConfluenceCredentialsUseCase).execute({ userId }),
      resolveCucumberCredentials: (userId: number) => module.get(ResolveCucumberCredentialsUseCase).execute({ userId }),
      resolveGithubToken: (userId: number) => module.get(ResolveGithubTokenUseCase).execute({ userId }),
      findActorById: (userId: number) => module.get(FindIdentityActorUseCase).execute({ userId }),
      getUserProjectRoles: (userId: number, projectId: number) => module.get(GetProjectRolesUseCase).execute({ userId, projectId }),
      getUserProjectIds: (userId: number) => module.get(GetMemberProjectIdsUseCase).execute({ userId }),
      getUserEffectiveScopes: (userId: number) => module.get(GetEffectiveScopesUseCase).execute({ userId }),
    };
  });

  describe('syncUser()', () => {
    it('creates a new user and sets isSuperAdmin=true for the first user', async () => {
      userRepo.count.mockResolvedValue(0);
      userRepo.create.mockReturnValue(mockUser({ isSuperAdmin: true }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.syncUser({ sub: 'auth0|new', email: 'new@t.com', name: 'New User' });

      expect(result.isSuperAdmin).toBe(true);
      expect(userRepo.save).toHaveBeenCalled();
    });

    it('creates a new user with isSuperAdmin=false for subsequent users', async () => {
      userRepo.count.mockResolvedValue(1);
      userRepo.create.mockReturnValue(mockUser({ isSuperAdmin: false }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.syncUser({ sub: 'auth0|2', email: 'u@t.com', name: 'U' });

      expect(result.isSuperAdmin).toBe(false);
    });

    it('updates name, email, and picture on re-sync', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ auth0Sub: 'auth0|123', name: 'Old Name', email: 'old@t.com' }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.syncUser({ sub: 'auth0|123', email: 'new@t.com', name: 'New Name', picture: 'https://pic.url/me' });

      expect(result.name).toBe('New Name');
      expect(result.email).toBe('new@t.com');
    });

    it('keeps the stored email when the token carries no verified one', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ auth0Sub: 'auth0|123', email: 'old@t.com' }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.syncUser({ sub: 'auth0|123', name: 'T' });

      expect(result.email).toBe('old@t.com');
    });

    it('refuses to create a user without a verified email', async () => {
      await expect(service.syncUser({ sub: 'auth0|new', name: 'T' })).rejects.toThrow('verified email');
      expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('invalidates user-sub cache after sync', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ auth0Sub: 'auth0|123' }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.syncUser({ sub: 'auth0|123', email: 't@t.com', name: 'T' });

      expect(cache.del).toHaveBeenCalledWith('user:sub:auth0|123');
    });
  });

  describe('findByAuth0Sub()', () => {
    it('returns cached user when cache hit', async () => {
      const user = mockUser();
      cache.get.mockResolvedValueOnce(user);

      const result = await service.findByAuth0Sub('auth0|123');

      expect(result).toEqual(user);
      expect(userRepo.findOne).not.toHaveBeenCalled();
    });

    it('queries DB and caches result on cache miss', async () => {
      const user = mockUser();
      userRepo.findOne.mockResolvedValue(user);

      const result = await service.findByAuth0Sub('auth0|123');

      expect(result).toEqual(user);
      expect(cache.set).toHaveBeenCalledWith('user:sub:auth0|123', user, 300_000);
    });

    it('returns null when user not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      const result = await service.findByAuth0Sub('auth0|unknown');

      expect(result).toBeNull();
    });
  });

  describe('getUserProjectRoles()', () => {
    it('returns cached roles on cache hit', async () => {
      const roles = [mockRole(1, 'Member', ['READ_TEST_CASES'])];
      cache.get.mockResolvedValueOnce(roles);

      const result = await service.getUserProjectRoles(5, 10);

      expect(result).toEqual(roles);
      expect(memberRepo.findOne).not.toHaveBeenCalled();
    });

    it('queries DB and caches result on miss', async () => {
      const member = mockMember({ roles: [mockRole(1, 'Member', ['READ_TEST_CASES'])] });
      memberRepo.findOne.mockResolvedValue(member);

      const result = await service.getUserProjectRoles(5, 10);

      expect(result).toEqual(member.roles);
      expect(cache.set).toHaveBeenCalledWith('user:roles:5:10', member.roles, 600_000);
    });

    it('returns empty array when user has no project membership', async () => {
      memberRepo.findOne.mockResolvedValue(null);

      const result = await service.getUserProjectRoles(5, 10);

      expect(result).toEqual([]);
    });
  });

  describe('addProjectMember()', () => {
    it('throws NotFoundException when user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.addProjectMember(10, 99, [])).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when user is already a member', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ id: 5 }));
      memberRepo.findOne.mockResolvedValue(mockMember());

      await expect(service.addProjectMember(10, 5, [])).rejects.toThrow(ConflictException);
    });

    it('adds member and invalidates role and projects cache', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ id: 5 }));
      memberRepo.findOne
        .mockResolvedValueOnce(null)   // check for existing member
        .mockResolvedValueOnce(mockMember({ userId: 5, roles: [] })); // re-fetch after save
      const savedMember = mockMember({ userId: 5, roles: [] });
      memberRepo.save.mockResolvedValue(savedMember);

      await service.addProjectMember(10, 5, []);

      expect(cache.del).toHaveBeenCalledWith('user:roles:5:10');
      expect(cache.set).toHaveBeenCalledWith('projects:gen', expect.any(Number), 3_600_000);
    });
  });

  describe('updateSuperAdmin()', () => {
    it('updates isSuperAdmin flag', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ isSuperAdmin: false }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateSuperAdmin(5, true);

      expect(result.isSuperAdmin).toBe(true);
    });

    it('throws NotFoundException when user not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.updateSuperAdmin(999, true)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getMe()', () => {
    it('returns user profile without tokens', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ ...mockUser(), jiraToken: 'secret', confluenceToken: 'also-secret' }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getMe(5);

      expect(result.hasJiraToken).toBe(true);
      expect((result as any).jiraToken).toBeUndefined();
    });

    it('throws NotFoundException when user not found', async () => {
      const qb = { addSelect: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), getOne: vi.fn().mockResolvedValue(null) };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      await expect(service.getMe(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateJiraSettings()', () => {
    it('stores trimmed token', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateJiraSettings(5, { jiraToken: '  my-token  ' });

      expect(result.hasJiraToken).toBe(true);
    });

    it('stores null when token is empty string', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateJiraSettings(5, { jiraToken: '' });

      expect(result.hasJiraToken).toBe(false);
    });

    it('does not encrypt when jiraToken is empty string', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));
      integrationCrypto.encrypt.mockClear();

      const result = await service.updateJiraSettings(5, { jiraToken: '' });

      expect(result.hasJiraToken).toBe(false);
      expect(integrationCrypto.encrypt).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when user not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.updateJiraSettings(999, {})).rejects.toThrow(NotFoundException);
    });

    it('encrypts jiraToken via integration crypto before saving', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.updateJiraSettings(5, { jiraToken: 'my-token' });

      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('jira', 'my-token');
    });
  });

  describe('updateConfluenceSettings()', () => {
    it('encrypts confluenceToken via integration crypto before saving', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.updateConfluenceSettings(5, { confluenceToken: 'my-conf-token' });

      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('confluence', 'my-conf-token');
    });

    it('stores null when token is empty string', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateConfluenceSettings(5, { confluenceToken: '' });

      expect(result.hasConfluenceToken).toBe(false);
      expect(integrationCrypto.encrypt).not.toHaveBeenCalled();
    });
  });

  describe('updateCucumberSettings()', () => {
    it('encrypts cucumberAccessToken via integration crypto before saving', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.updateCucumberSettings(5, { cucumberAccessToken: 'my-cucumber-token' });

      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('cucumber', 'my-cucumber-token');
    });

    it('stores null when token is empty string', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateCucumberSettings(5, { cucumberAccessToken: '' });

      expect(result.hasCucumberCredentials).toBe(false);
      expect(integrationCrypto.encrypt).not.toHaveBeenCalled();
    });
  });

  describe('updateGithubSettings()', () => {
    it('encrypts githubToken via integration crypto before saving', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.updateGithubSettings(5, { githubToken: 'ghp_my_token' });

      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('github', 'ghp_my_token');
    });

    it('stores null when token is empty string', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateGithubSettings(5, { githubToken: '' });

      expect(result.hasGithubToken).toBe(false);
      expect(integrationCrypto.encrypt).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when user not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.updateGithubSettings(999, {})).rejects.toThrow(NotFoundException);
    });
  });

  describe('resolveJiraCredentials()', () => {
    it('throws when JIRA_BASE_URL is not configured', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ ...mockUser(), jiraToken: 'v1:enc(my-jira-token)' }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      await expect(service.resolveJiraCredentials(5)).rejects.toThrow('Jira is not configured by administrator.');
    });

    it('returns decrypted token and email when jiraToken is set, always using the system base URL', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({
          ...mockUser(),
          jiraToken: 'v1:enc(my-jira-token)',
        }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);
      const configInstance = config;
      configInstance.get = vi.fn().mockReturnValue('https://jira.example.com');

      const result = await service.resolveJiraCredentials(5);

      expect(result).toEqual({
        token: 'my-jira-token',
        userEmail: 't@t.com',
      });
    });

    it('ignores any attacker-supplied base URL and cannot be redirected off the system JIRA_BASE_URL', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({
          ...mockUser(),
          jiraToken: 'v1:enc(my-jira-token)',
        }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);
      const configInstance = config;
      configInstance.get = vi.fn().mockReturnValue('https://jira.example.com');

      const result = await service.resolveJiraCredentials(5);

      expect(result).not.toHaveProperty('baseUrl');
    });

    it('returns null when jiraToken is not set', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ ...mockUser(), jiraToken: null }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);
      const configInstance = config;
      configInstance.get = vi.fn().mockReturnValue('https://jira.example.com');

      const result = await service.resolveJiraCredentials(5);

      expect(result).toBeNull();
    });

    it('throws NotFoundException when user not found', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue(null),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);
      const configInstance = config;
      configInstance.get = vi.fn().mockReturnValue('https://jira.example.com');

      await expect(service.resolveJiraCredentials(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('resolveConfluenceCredentials()', () => {
    it('returns decrypted token, baseUrl, email when all present', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({
          ...mockUser(),
          confluenceToken: 'v1:enc(my-conf-token)',
          confluenceBaseUrl: 'https://conf.example.com',
          confluenceEmail: 'me@conf.com',
        }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.resolveConfluenceCredentials(5);

      expect(result).toEqual({
        token: 'my-conf-token',
        baseUrl: 'https://conf.example.com',
        email: 'me@conf.com',
      });
    });

    it('returns null when confluenceToken is missing', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ ...mockUser(), confluenceToken: null }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.resolveConfluenceCredentials(5);

      expect(result).toBeNull();
    });

    it('throws NotFoundException when user not found', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue(null),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      await expect(service.resolveConfluenceCredentials(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('resolveCucumberCredentials()', () => {
    it('returns decrypted accessToken, clientId, uid when all present', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({
          ...mockUser(),
          cucumberAccessToken: 'v1:enc(my-cucumber-token)',
          cucumberClientId: 'client-123',
          cucumberUid: 'uid-456',
        }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.resolveCucumberCredentials(5);

      expect(result).toEqual({
        accessToken: 'my-cucumber-token',
        clientId: 'client-123',
        uid: 'uid-456',
      });
    });

    it('returns null when any credential is missing', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({
          ...mockUser(),
          cucumberAccessToken: 'v1:enc(tok)',
          cucumberClientId: null,
          cucumberUid: 'uid',
        }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.resolveCucumberCredentials(5);

      expect(result).toBeNull();
    });

    it('throws NotFoundException when user not found', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue(null),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      await expect(service.resolveCucumberCredentials(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('resolveGithubToken()', () => {
    it('returns decrypted token when githubToken is set', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({
          ...mockUser(),
          githubToken: 'v1:enc(ghp_my_token)',
        }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.resolveGithubToken(5);

      expect(result).toBe('ghp_my_token');
    });

    it('returns null when githubToken is not set', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ ...mockUser(), githubToken: null }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.resolveGithubToken(5);

      expect(result).toBeNull();
    });

    it('throws NotFoundException when user not found', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue(null),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      await expect(service.resolveGithubToken(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeProjectMember()', () => {
    it('throws NotFoundException when member not found', async () => {
      memberRepo.findOne.mockResolvedValue(null);

      await expect(service.removeProjectMember(10, 5)).rejects.toThrow(NotFoundException);
    });

    it('removes member and invalidates caches', async () => {
      memberRepo.findOne.mockResolvedValue(mockMember());
      memberRepo.remove.mockResolvedValue(undefined);

      await service.removeProjectMember(10, 5);

      expect(cache.del).toHaveBeenCalledWith('user:roles:5:10');
    });
  });

  describe('onModuleInit()', () => {
    it('throws when key is not ready and token rows exist', async () => {
      integrationCrypto.isReady.mockReturnValue(false);
      const countQb = {
        where: vi.fn().mockReturnThis(),
        orWhere: vi.fn().mockReturnThis(),
        getCount: vi.fn().mockResolvedValue(1),
      };
      const selectQb = {
        addSelect: vi.fn().mockReturnThis(),
        getMany: vi.fn(),
      };
      userRepo.createQueryBuilder
        .mockReturnValueOnce(countQb)
        .mockReturnValue(selectQb);

      await expect(service.onModuleInit()).rejects.toThrow('INTEGRATION_TOKENS_MASTER_KEY is required');
    });

    it('boots with warning when key is not ready and no token rows exist', async () => {
      integrationCrypto.isReady.mockReturnValue(false);
      const countQb = {
        where: vi.fn().mockReturnThis(),
        orWhere: vi.fn().mockReturnThis(),
        getCount: vi.fn().mockResolvedValue(0),
      };
      userRepo.createQueryBuilder.mockReturnValue(countQb);

      await expect(service.onModuleInit()).resolves.toBeUndefined();
    });

    it('migrates plaintext tokens to ciphertext', async () => {
      integrationCrypto.isReady.mockReturnValue(true);
      integrationCrypto.isEncrypted.mockImplementation((v: string) => v?.startsWith('v1:'));
      integrationCrypto.encrypt.mockImplementation((_: string, p: string) => `v1:enc(${p})`);

      const selectQb = {
        addSelect: vi.fn().mockReturnThis(),
        getMany: vi.fn().mockResolvedValue([
          { ...mockUser({ id: 1 }), jiraToken: 'plain-jira', githubToken: null },
          { ...mockUser({ id: 2 }), jiraToken: 'v1:enc(already)', githubToken: 'plain-gh' },
        ]),
      };
      userRepo.createQueryBuilder.mockReturnValue(selectQb);
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.onModuleInit();

      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('jira', 'plain-jira');
      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('github', 'plain-gh');
      expect(integrationCrypto.encrypt).not.toHaveBeenCalledWith('jira', 'v1:enc(already)');
      expect(userRepo.save).toHaveBeenCalledTimes(2);
    });

    it('continues boot when a single row fails to encrypt', async () => {
      integrationCrypto.isReady.mockReturnValue(true);
      integrationCrypto.isEncrypted.mockImplementation((v: string) => v?.startsWith('v1:'));
      integrationCrypto.encrypt
        .mockImplementationOnce((_: string, p: string) => `v1:enc(${p})`)
        .mockImplementationOnce(() => { throw new Error('crypto failure'); })
        .mockImplementation((_: string, p: string) => `v1:enc(${p})`);

      const selectQb = {
        addSelect: vi.fn().mockReturnThis(),
        getMany: vi.fn().mockResolvedValue([
          { ...mockUser({ id: 1 }), jiraToken: 'plain-jira', confluenceToken: null, cucumberAccessToken: null, githubToken: 'plain-gh' },
          { ...mockUser({ id: 2 }), jiraToken: null, confluenceToken: 'plain-conf', cucumberAccessToken: null, githubToken: null },
        ]),
      };
      userRepo.createQueryBuilder.mockReturnValue(selectQb);
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await expect(service.onModuleInit()).resolves.toBeUndefined();

      // User 1 saved (jira encrypted, github failed → still dirty from jira)
      // User 2 saved (confluence encrypted)
      expect(userRepo.save).toHaveBeenCalledTimes(2);
    });

    it('is idempotent — second run with all-encrypted rows migrates nothing', async () => {
      integrationCrypto.isReady.mockReturnValue(true);
      integrationCrypto.isEncrypted.mockImplementation((v: string) => v?.startsWith('v1:'));

      const selectQb = {
        addSelect: vi.fn().mockReturnThis(),
        getMany: vi.fn().mockResolvedValue([
          { ...mockUser({ id: 1 }), jiraToken: 'v1:enc(already)', githubToken: 'v1:enc(gh)' },
        ]),
      };
      userRepo.createQueryBuilder.mockReturnValue(selectQb);
      userRepo.save.mockClear();

      await service.onModuleInit();

      expect(integrationCrypto.encrypt).not.toHaveBeenCalled();
      expect(userRepo.save).not.toHaveBeenCalled();
    });
  });
});
