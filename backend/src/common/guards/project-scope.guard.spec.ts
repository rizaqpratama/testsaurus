import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { ProjectScopeGuard } from './project-scope.guard';
import { UsersService } from '../../users/users.service';
import { User } from '../../users/user.entity';
import { Scope } from '../scopes';
import { API_KEY_AUTH_FLAG, API_KEY_REQUEST_KEY } from './api-key.guard';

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
  let mockUsersService: { getUserProjectRoles: vi.Mock };
  let reflector: { get: vi.Mock };

  beforeEach(async () => {
    mockDataSource = {
      getRepository: vi.fn().mockReturnValue({
        findOne: vi.fn().mockResolvedValue(null),
      }),
    };
    mockUsersService = {
      getUserProjectRoles: vi.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectScopeGuard,
        { provide: Reflector, useValue: { get: vi.fn() } },
        { provide: DataSource, useValue: mockDataSource },
        { provide: UsersService, useValue: mockUsersService },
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

    it('allows access when key has the required scope', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES, Scope.WRITE_TEST_CASES], null);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when key lacks required scope', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_CASES], entityType: null });
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('allows access when key has any required scope', async () => {
      reflector.get.mockReturnValue({ scopes: [Scope.WRITE_TEST_CASES, Scope.READ_TEST_CASES], entityType: null });
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('throws ForbiddenException when key.projectIds does not include the target project', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], [99, 88]);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('allows when key.projectIds is null (all projects)', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('allows when projectId is in key.projectIds array', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], [10, 20]);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('skips getUserProjectRoles entirely for API key auth', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);
      await guard.canActivate(ctx);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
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

  describe('projectId resolution by entityType', () => {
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
});
