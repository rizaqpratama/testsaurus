import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { API_KEY_AUTH_FLAG, API_KEY_REQUEST_KEY } from '../src/identity/public/api-key.guard';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { IdentityPrincipal as User } from '../src/identity/public/identity.types';
import { ProjectOwnershipRegistry } from '../src/identity/public/project-ownership.registry';
import { ProjectScopeGuard } from '../src/identity/public/project-scope.guard';
import { Scope } from '../src/identity/public/scopes';
import { IntelligenceProjectOwnershipAdapter } from '../src/intelligence/adapters/project-ownership.adapter';
import { ExecutionProjectOwnershipAdapter } from '../src/test-execution/adapters/project-ownership.adapter';
import { CatalogProjectOwnershipAdapter } from '../src/test-management/adapters/project-ownership.adapter';

const mockContext = (reqOverrides: Record<string, any> = {}): ExecutionContext => {
  const req = {
    params: { projectId: '10' },
    user: undefined as User | undefined,
    jwtPayload: undefined,
    ...reqOverrides,
  };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
};

const regularUser = { id: 5, email: 't@t.com', name: 'T', auth0Sub: 'auth0|1', isSuperAdmin: false } as User;
const superAdminUser = { id: 1, email: 'a@a.com', name: 'A', auth0Sub: 'auth0|admin', isSuperAdmin: true } as User;

const makeReflector = (meta: any) =>
  vi.fn().mockReturnValue(meta);

describe('ProjectScopeGuard', () => {
  let guard: ProjectScopeGuard;
  let mockDataSource: { getRepository: vi.Mock };
  let mockUsersService: { getUserProjectRoles: vi.Mock; getUserEffectiveScopes: vi.Mock };
  let reflector: { get: vi.Mock };

  beforeEach(async () => {
    mockDataSource = {
      getRepository: vi.fn().mockReturnValue({
        findOne: vi.fn().mockResolvedValue(null),
      }),
    };
    mockUsersService = {
      getUserProjectRoles: vi.fn().mockResolvedValue([]),
      getUserEffectiveScopes: vi.fn().mockResolvedValue(new Set()),
    };

    const registry = new ProjectOwnershipRegistry();
    new CatalogProjectOwnershipAdapter(mockDataSource as unknown as DataSource, registry).onModuleInit();
    new ExecutionProjectOwnershipAdapter(mockDataSource as unknown as DataSource, registry).onModuleInit();
    new IntelligenceProjectOwnershipAdapter(mockDataSource as unknown as DataSource, registry).onModuleInit();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectScopeGuard,
        { provide: Reflector, useValue: { get: vi.fn() } },
        { provide: ProjectOwnershipRegistry, useValue: registry },
        { provide: IdentityFacade, useValue: mockUsersService },
      ],
    }).compile();

    guard = module.get<ProjectScopeGuard>(ProjectScopeGuard);
    reflector = module.get(Reflector) as { get: vi.Mock };
  });

  describe('preconditions', () => {
    it('throws UnauthorizedException when req.user is missing', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.READ_TEST_CASES], entityType: null });
      const ctx = mockContext({ user: undefined, params: { projectId: '10' } });

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    });

    it('allows when @RequireScope is not present (no metadata)', async () => {
      reflector.get.mockReturnValue(undefined);
      const ctx = mockContext({ user: regularUser, params: { projectId: '10' } });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
    });
  });

  describe('all-of scope requirements for review', () => {
    beforeEach(() => {
      reflector.get.mockReturnValue({ scopes: [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS], entityType: null, all: true });
    });

    it('rejects a JWT reader missing either scope', async () => {
      for (const scope of [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]) {
        mockUsersService.getUserProjectRoles.mockResolvedValue([{ scopes: [scope] }]);
        await expect(guard.canActivate(mockContext({ user: regularUser }))).rejects.toThrow(ForbiddenException);
      }
    });

    it('accepts the union of both scopes across project roles', async () => {
      mockUsersService.getUserProjectRoles.mockResolvedValue([{ scopes: [Scope.READ_TEST_CASES] }, { scopes: [Scope.READ_TEST_RUNS] }]);
      await expect(guard.canActivate(mockContext({ user: regularUser }))).resolves.toBe(true);
    });

    it('requires both embedded API-key scopes, even for a super-admin owner', async () => {
      const context = (scopes: Scope[], projectIds = [10]) => mockContext({ user: superAdminUser,
        [API_KEY_AUTH_FLAG]: true, [API_KEY_REQUEST_KEY]: { scopes, projectIds } });
      await expect(guard.canActivate(context([Scope.READ_TEST_CASES]))).rejects.toThrow(ForbiddenException);
      await expect(guard.canActivate(context([Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]))).resolves.toBe(true);
      await expect(guard.canActivate(context([Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS], [99]))).rejects.toThrow(ForbiddenException);
    });

    it('does not authorize promotion with write-run or execute-run permission', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS, Scope.WRITE_TEST_CASES], entityType: null, all: true });
      mockUsersService.getUserProjectRoles.mockResolvedValue([{ scopes: [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS, Scope.WRITE_TEST_RUNS, Scope.EXECUTE_TEST_RUNS] }]);
      await expect(guard.canActivate(mockContext({ user: regularUser }))).rejects.toThrow(ForbiddenException);
    });
  });

  describe('API key auth branch — when req.apiKeyAuth is true', () => {
    const makeApiKeyCtx = (scopes: string[], projectIds: number[] | null, user: User = regularUser) =>
      mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes, projectIds },
        user,
        params: { projectId: '10' },
      });

    beforeEach(() => {
      reflector.get.mockReturnValue({ scopes: [Scope.READ_TEST_CASES], entityType: null });
    });

    it('allows access when key has the required scope and the owner currently holds membership', async () => {
      mockUsersService.getUserProjectRoles.mockResolvedValue([{ id: 1, name: 'Member', scopes: [] } as any]);
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES, Scope.WRITE_TEST_CASES], null);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 10);
    });

    it('throws ForbiddenException when key lacks required scope, without checking membership', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_CASES], entityType: null });
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });

    it('allows access when key has any required scope and the owner currently holds membership', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_CASES, Scope.READ_TEST_CASES], entityType: null });
      mockUsersService.getUserProjectRoles.mockResolvedValue([{ id: 1, name: 'Member', scopes: [] } as any]);
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('throws ForbiddenException when key.projectIds does not include the target project, without checking membership', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], [99, 88]);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });

    it('allows when key.projectIds is null (all projects) and the owner currently holds membership', async () => {
      mockUsersService.getUserProjectRoles.mockResolvedValue([{ id: 1, name: 'Member', scopes: [] } as any]);
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('allows when projectId is in key.projectIds array and the owner currently holds membership', async () => {
      mockUsersService.getUserProjectRoles.mockResolvedValue([{ id: 1, name: 'Member', scopes: [] } as any]);
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], [10, 20]);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('throws ForbiddenException when the key owner is no longer a member of the project (NVQA-21587)', async () => {
      mockUsersService.getUserProjectRoles.mockResolvedValue([]);
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], [10, 20]);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 10);
    });

    it('skips the live membership check entirely for a super-admin key owner', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null, superAdminUser);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });

    it("re-validates a formerly-super-admin owner's null-projectIds key against current membership, rejecting when absent", async () => {
      const formerAdmin = { ...regularUser, isSuperAdmin: false } as User;
      mockUsersService.getUserProjectRoles.mockResolvedValue([]);
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null, formerAdmin);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(formerAdmin.id, 10);
    });

    it("allows a formerly-super-admin owner's null-projectIds key when they still hold membership", async () => {
      const formerAdmin = { ...regularUser, isSuperAdmin: false } as User;
      mockUsersService.getUserProjectRoles.mockResolvedValue([{ id: 1, name: 'Member', scopes: [] } as any]);
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null, formerAdmin);

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });
  });

  describe('JWT auth branch — super-admin bypass', () => {
    it('allows super-admin regardless of project membership', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_CASES], entityType: null });
      const ctx = mockContext({ user: superAdminUser, params: { projectId: '10' } });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });
  });

  describe('JWT auth branch — role-based scope check', () => {
    beforeEach(() => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_CASES], entityType: null });
    });

    it('allows when user has a role with the required scope', async () => {
      const ctx = mockContext({ user: regularUser, params: { projectId: '10' } });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Member', scopes: [Scope.WRITE_TEST_CASES, Scope.READ_TEST_CASES] } as any,
      ]);

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
    });

    it('throws ForbiddenException when user has no roles on the project', async () => {
      const ctx = mockContext({ user: regularUser, params: { projectId: '10' } });
      mockUsersService.getUserProjectRoles.mockResolvedValue([]);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException when user role lacks the required scope', async () => {
      const ctx = mockContext({ user: regularUser, params: { projectId: '10' } });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Viewer', scopes: [Scope.READ_TEST_CASES] } as any,
      ]);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('allows when user has any required scope', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_CASES, Scope.READ_TEST_CASES], entityType: null });
      const ctx = mockContext({ user: regularUser, params: { projectId: '10' } });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Viewer', scopes: [Scope.READ_TEST_CASES] } as any,
      ]);

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });
  });

  describe('projectId resolution from params', () => {
    beforeEach(() => {
      reflector.get.mockReturnValue({ scopes: [Scope.READ_TEST_CASES], entityType: null });
    });

    it('resolves projectId from params.projectId directly', async () => {
      const ctx = mockContext({ user: superAdminUser, params: { projectId: '42' } });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
    });

    it('throws ForbiddenException when projectId cannot be resolved', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.READ_TEST_CASES], entityType: null });
      const ctx = mockContext({ user: regularUser, params: {} });
      mockUsersService.getUserProjectRoles.mockResolvedValue([]);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('optional routes — projectId resolved from a query param', () => {
    const optionalMeta = {
      scopes: [Scope.READ_TEST_CASES],
      entityType: null,
      optional: true,
    };

    it('allows through when projectId is absent AND the caller holds the required scope somewhere (service scopes results itself)', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      mockUsersService.getUserEffectiveScopes.mockResolvedValue(new Set([Scope.READ_TEST_CASES]));
      const ctx = mockContext({ user: regularUser, params: {}, query: {} });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
      expect(mockUsersService.getUserEffectiveScopes).toHaveBeenCalledWith(regularUser.id);
    });

    it('throws ForbiddenException when projectId is absent and the caller holds the scope nowhere', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      mockUsersService.getUserEffectiveScopes.mockResolvedValue(new Set([Scope.WRITE_TAGS]));
      const ctx = mockContext({ user: regularUser, params: {}, query: {} });

      await expect(guard.canActivate(ctx)).rejects.toThrow('Requires any of scopes');
    });

    it('allows a super admin through when projectId is absent, without a scope lookup', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      const ctx = mockContext({ user: superAdminUser, params: {}, query: {} });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      expect(mockUsersService.getUserEffectiveScopes).not.toHaveBeenCalled();
    });

    it('allows an unrestricted API key through when projectId is absent and it holds the scope', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      const ctx = mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes: [Scope.READ_TEST_CASES], projectIds: null },
        user: regularUser,
        params: {},
        query: {},
      });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
    });

    it('throws ForbiddenException for an unrestricted API key missing the scope when projectId is absent', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      const ctx = mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes: [Scope.WRITE_TAGS], projectIds: null },
        user: regularUser,
        params: {},
        query: {},
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow('API key requires any of scopes');
    });

    it('throws ForbiddenException for a project-restricted API key when projectId is absent, even with the right scope', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      const ctx = mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes: [Scope.READ_TEST_CASES], projectIds: [5] },
        user: regularUser,
        params: {},
        query: {},
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow('API key is restricted to specific projects');
    });

    it('enforces membership when projectId is supplied via the default "projectId" query param', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      const ctx = mockContext({ user: regularUser, params: {}, query: { projectId: '3' } });
      mockUsersService.getUserProjectRoles.mockResolvedValue([]);

      await expect(guard.canActivate(ctx)).rejects.toThrow('Not a member of this project');
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 3);
    });

    it('allows when the user is a member of the project named in the query param', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      const ctx = mockContext({ user: regularUser, params: {}, query: { projectId: '3' } });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Member', scopes: [Scope.READ_TEST_CASES] } as any,
      ]);

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
    });

    it('reads projectId from a custom query param name when configured', async () => {
      reflector.get.mockReturnValue({ ...optionalMeta, projectIdQueryParam: 'testsaurusProjectId' });
      const ctx = mockContext({ user: regularUser, params: {}, query: { testsaurusProjectId: '7' } });
      mockUsersService.getUserProjectRoles.mockResolvedValue([]);

      await expect(guard.canActivate(ctx)).rejects.toThrow('Not a member of this project');
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 7);
    });

    it('does not fall through to a query param when the route is not marked optional', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.READ_TEST_CASES], entityType: null });
      const ctx = mockContext({ user: regularUser, params: {}, query: { projectId: '3' } });

      await expect(guard.canActivate(ctx)).rejects.toThrow('Cannot resolve project');
    });

    it('ignores a repeated (array) query param, falls through as unresolved, and still enforces scope', async () => {
      reflector.get.mockReturnValue(optionalMeta);
      mockUsersService.getUserEffectiveScopes.mockResolvedValue(new Set([Scope.READ_TEST_CASES]));
      const ctx = mockContext({ user: regularUser, params: {}, query: { projectId: ['1', '2'] } });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });
  });

  describe('projectId resolution by entityType', () => {
    it('resolves TestRun scope from runId before a nested itemId', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_RUNS], entityType: 'TestRun' });
      const findOne = vi.fn().mockResolvedValue({ projectId: 10 });
      mockDataSource.getRepository.mockReturnValue({ findOne });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Member', scopes: [Scope.WRITE_TEST_RUNS] } as any,
      ]);
      const ctx = mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes: [Scope.WRITE_TEST_RUNS], projectIds: [10] },
        user: regularUser,
        params: { runId: '66', executionId: '74', itemId: '2375' },
      });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(findOne).toHaveBeenCalledWith({ where: { id: 66 }, select: ['projectId'] });
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 10);
    });

    it('resolves TestRun scope from runId when the nested route has no itemId', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_RUNS], entityType: 'TestRun' });
      const findOne = vi.fn().mockResolvedValue({ projectId: 10 });
      mockDataSource.getRepository.mockReturnValue({ findOne });
      const ctx = mockContext({
        user: superAdminUser,
        params: { runId: '66', executionId: '74' },
      });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(findOne).toHaveBeenCalledWith({ where: { id: 66 }, select: ['projectId'] });
    });

    it('resolves projectId from TestRunItem via itemId + entityType', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.EXECUTE_TEST_RUNS], entityType: 'TestRunItem' });
      const ctx = mockContext({ user: regularUser, params: { runId: '26', itemId: '118' } });
      mockDataSource.getRepository.mockReturnValue({
        findOne: vi.fn().mockResolvedValue({ testRun: { projectId: 10 } }),
      });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Member', scopes: [Scope.EXECUTE_TEST_RUNS] } as any,
      ]);

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 10);
    });

    it('throws ForbiddenException when TestRunItem entityType resolves a project user is not a member of', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.EXECUTE_TEST_RUNS], entityType: 'TestRunItem' });
      const ctx = mockContext({ user: regularUser, params: { runId: '26', itemId: '118' } });
      mockDataSource.getRepository.mockReturnValue({
        findOne: vi.fn().mockResolvedValue({ testRun: { projectId: 999 } }),
      });
      mockUsersService.getUserProjectRoles.mockResolvedValue([]);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 999);
    });
  });

  // GET /uploads/*key (issue #96) identifies the artifact by its storage key rather
  // than a numeric id, so the guard has to resolve the project from storedName.
  describe('projectId resolution from a storage key (/uploads/*key)', () => {
    const uploadsMeta = { scopes: [Scope.READ_TEST_RUNS], entityType: 'TestRunArtifact' };

    it('resolves the project from the artifact owning that storage key', async () => {
      reflector.get.mockReturnValue(uploadsMeta);
      const findOne = vi.fn().mockResolvedValue({ testRunItem: { testRun: { projectId: 10 } } });
      mockDataSource.getRepository.mockReturnValue({ findOne });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Tester', scopes: [Scope.READ_TEST_RUNS] } as any,
      ]);
      const ctx = mockContext({ user: regularUser, params: { key: 'artifacts/abc-123.png' } });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { storedName: 'artifacts/abc-123.png' } }),
      );
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 10);
    });

    it('canonicalizes CI ingest keys whose idempotency digest was URL-decoded', async () => {
      reflector.get.mockReturnValue(uploadsMeta);
      const stored =
        'test-runs/61/ingests/sha256%3A7fb7ff1c44ca7ad4a4b36ae00135a313dc6d53852c4ef49c0f8735bec0a1482c/27676919/log.txt';
      const findOne = vi.fn().mockResolvedValue({ testRunItem: { testRun: { projectId: 10 } } });
      mockDataSource.getRepository.mockReturnValue({ findOne });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Tester', scopes: [Scope.READ_TEST_RUNS] } as any,
      ]);
      const decoded =
        'test-runs/61/ingests/sha256:7fb7ff1c44ca7ad4a4b36ae00135a313dc6d53852c4ef49c0f8735bec0a1482c/27676919/log.txt';
      const ctx = mockContext({ user: regularUser, params: { key: decoded } });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { storedName: stored } }),
      );
    });

    it('rejoins a wildcard key that Express split into segments', async () => {
      // `uploads/*key` yields an array for a nested key; the stored column holds
      // the whole path, so the segments have to go back together before lookup.
      reflector.get.mockReturnValue(uploadsMeta);
      const findOne = vi.fn().mockResolvedValue({ testRunItem: { testRun: { projectId: 10 } } });
      mockDataSource.getRepository.mockReturnValue({ findOne });
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Tester', scopes: [Scope.READ_TEST_RUNS] } as any,
      ]);
      const ctx = mockContext({ user: regularUser, params: { key: ['artifacts', 'abc-123.png'] } });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { storedName: 'artifacts/abc-123.png' } }),
      );
    });

    it('refuses a key with no artifact behind it', async () => {
      // This is what keeps the route to test-run artifacts. Backup archives, AI
      // chat context files and knowledge uploads share the bucket and must not be
      // reachable here just because someone guessed a key.
      reflector.get.mockReturnValue(uploadsMeta);
      mockDataSource.getRepository.mockReturnValue({ findOne: vi.fn().mockResolvedValue(null) });
      const ctx = mockContext({ user: regularUser, params: { key: 'backups/project-10.zip' } });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });
  });

  // The CI-ingest route (POST /runs/ingest) carries the run id in the
  // body (JSON) or the query string (multipart, whose body multer parses after guards run).
  describe('projectId resolution from runId fallback (ingest routes)', () => {
    const ingestMeta = { scopes: [Scope.EXECUTE_TEST_RUNS], entityType: 'TestRun' };

    const mockTestRunRepo = (projectId: number | null) => {
      mockDataSource.getRepository.mockReturnValue({
        findOne: vi.fn().mockResolvedValue(projectId === null ? null : { projectId }),
      });
    };

    beforeEach(() => {
      reflector.get.mockReturnValue(ingestMeta);
    });

    it('resolves the project from body.runId when no param matches (JSON ingest)', async () => {
      mockTestRunRepo(10);
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Tester', scopes: [Scope.EXECUTE_TEST_RUNS] } as any,
      ]);
      const ctx = mockContext({ user: regularUser, params: {}, body: { runId: 7 } });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 10);
    });

    it('resolves the project from query.runId when the body is empty (multipart ingest)', async () => {
      mockTestRunRepo(10);
      mockUsersService.getUserProjectRoles.mockResolvedValue([
        { id: 1, name: 'Tester', scopes: [Scope.EXECUTE_TEST_RUNS] } as any,
      ]);
      const ctx = mockContext({ user: regularUser, params: {}, body: {}, query: { runId: '7' } });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 10);
    });

    it('throws ForbiddenException when the API key lacks EXECUTE_TEST_RUNS', async () => {
      mockTestRunRepo(10);
      const ctx = mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes: [Scope.READ_TEST_CASES], projectIds: null },
        user: regularUser,
        params: {},
        body: { runId: 7 },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it("throws ForbiddenException when the key's projectIds allowlist excludes the run's project", async () => {
      mockTestRunRepo(10);
      const ctx = mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes: [Scope.EXECUTE_TEST_RUNS], projectIds: [99] },
        user: regularUser,
        params: {},
        body: { runId: 7 },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('re-validates the key owner\'s live membership on an entityType-resolved project id, allowing when still a member', async () => {
      mockTestRunRepo(10);
      mockUsersService.getUserProjectRoles.mockResolvedValue([{ id: 1, name: 'Member', scopes: [] } as any]);
      const ctx = mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes: [Scope.EXECUTE_TEST_RUNS], projectIds: [10] },
        user: regularUser,
        params: {},
        body: { runId: 7 },
      });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(mockUsersService.getUserProjectRoles).toHaveBeenCalledWith(regularUser.id, 10);
    });

    it('re-validates the key owner\'s live membership on an entityType-resolved project id, rejecting once membership is gone', async () => {
      mockTestRunRepo(10);
      mockUsersService.getUserProjectRoles.mockResolvedValue([]);
      const ctx = mockContext({
        [API_KEY_AUTH_FLAG]: true,
        [API_KEY_REQUEST_KEY]: { scopes: [Scope.EXECUTE_TEST_RUNS], projectIds: [10] },
        user: regularUser,
        params: {},
        body: { runId: 7 },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException when runId matches no run', async () => {
      mockTestRunRepo(null);
      const ctx = mockContext({ user: superAdminUser, params: {}, body: { runId: 12345 } });

      await expect(guard.canActivate(ctx)).rejects.toThrow('Cannot resolve project');
    });

    it('fails closed when runId is absent (multipart without the ?runId= query param)', async () => {
      const ctx = mockContext({ user: superAdminUser, params: {}, body: {}, query: {} });

      await expect(guard.canActivate(ctx)).rejects.toThrow('Cannot resolve project');
    });

    it('fails closed for a repeated ?runId= query param (array)', async () => {
      const ctx = mockContext({ user: superAdminUser, params: {}, body: {}, query: { runId: ['1', '2'] } });

      await expect(guard.canActivate(ctx)).rejects.toThrow('Cannot resolve project');
    });

    it('does not consult the runId fallback when a param already resolves the project', async () => {
      const findOne = vi.fn().mockResolvedValue({ projectId: 999 });
      mockDataSource.getRepository.mockReturnValue({ findOne });
      const ctx = mockContext({ user: superAdminUser, params: { projectId: '10' }, body: { runId: 7 } });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(findOne).not.toHaveBeenCalled();
    });
  });
});
