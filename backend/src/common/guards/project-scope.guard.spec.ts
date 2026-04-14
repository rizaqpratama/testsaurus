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

describe('ProjectScopeGuard — API key auth branch', () => {
  let guard: ProjectScopeGuard;
  let mockDataSource: { getRepository: jest.Mock };
  let mockUsersService: { getUserProjectRoles: jest.Mock };
  let reflector: Reflector;

  const regularUser = { id: 5, email: 't@t.com', name: 'T', auth0Sub: 'auth0|1', isSuperAdmin: false } as User;

  const makeApiKeyCtx = (scopes: string[], projectIds: number[] | null, user: User = regularUser) =>
    mockContext({
      [API_KEY_AUTH_FLAG]: true,
      [API_KEY_REQUEST_KEY]: { scopes, projectIds },
      user,
      params: { projectId: '10' },
    });

  beforeEach(async () => {
    mockDataSource = {
      getRepository: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue(null),
      }),
    };
    mockUsersService = {
      getUserProjectRoles: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectScopeGuard,
        Reflector,
        { provide: DataSource, useValue: mockDataSource },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();

    guard = module.get<ProjectScopeGuard>(ProjectScopeGuard);
    reflector = module.get<Reflector>(Reflector);
    jest.spyOn(reflector, 'get').mockReturnValue({ scope: Scope.READ_TEST_CASES, entityType: null });
  });

  it('should throw UnauthorizedException when req.user is missing', async () => {
    const ctx = mockContext({ user: undefined, params: { projectId: '10' } });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  describe('when API key auth is active', () => {
    it('should allow access when key has the required scope', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES, Scope.WRITE_TEST_CASES], null);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
      // getUserProjectRoles should NOT be called for API key auth
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException when key lacks required scope', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);
      // Guard checks for WRITE_TEST_CASES but key only has READ_TEST_CASES
      jest.spyOn(reflector, 'get').mockReturnValue({ scope: Scope.WRITE_TEST_CASES, entityType: null });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when key is restricted to different projectIds', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], [99, 88]);
      const result = await guard.canActivate(ctx);
      await expect(result).rejects.toThrow(ForbiddenException);
    });

    it('should allow access when key has null projectIds (all projects)', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('should allow access when projectId is in key.projectIds array', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], [10, 20]);
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('should skip JWT role check entirely for API key auth', async () => {
      const ctx = makeApiKeyCtx([Scope.READ_TEST_CASES], null);
      await guard.canActivate(ctx);
      expect(mockUsersService.getUserProjectRoles).not.toHaveBeenCalled();
    });
  });
});
