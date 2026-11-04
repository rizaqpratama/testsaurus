import { ExecutionContext } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '../../identity/public/auth.guard';
import { IdentityFacade } from '../../identity/public/identity.facade';
import { API_KEY_AUTH_FLAG } from '../../identity/public/api-key.guard';

const mockUser = { id: 5, email: 't@t.com', name: 'Test', auth0Sub: 'auth0|123', isSuperAdmin: false } as any;

const mockContext = (overrides: Record<string, any> = {}): ExecutionContext => {
  const req = { headers: {}, user: undefined, jwtPayload: undefined, ...overrides };
  return {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
};

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let reflector: Reflector;

  const mockUsersService = {
    findByAuth0Sub: vi.fn(),
  };

  const makeReflector = (overrides: Record<string, boolean> = {}) => ({
    get: vi.fn((key: string) => overrides[key] ?? false),
    getAllAndOverride: vi.fn((key: string) => overrides[key] ?? false),
  });

  beforeEach(async () => {
    vi.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthGuard,
        { provide: Reflector, useFactory: () => makeReflector() },
        { provide: IdentityFacade, useValue: mockUsersService },
      ],
    }).compile();

    guard = module.get<AuthGuard>(AuthGuard);
    reflector = module.get<Reflector>(Reflector);
  });

  describe('API key auth short-circuit', () => {
    it('returns true immediately when req.apiKeyAuth is true — skips JWT validation', async () => {
      const ctx = mockContext({ [API_KEY_AUTH_FLAG]: true, user: mockUser });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      expect(mockUsersService.findByAuth0Sub).not.toHaveBeenCalled();
    });

    it('does not throw even if findByAuth0Sub would fail', async () => {
      const ctx = mockContext({ [API_KEY_AUTH_FLAG]: true, user: mockUser });
      mockUsersService.findByAuth0Sub.mockRejectedValue(new Error('DB down'));

      // Should NOT throw — API key auth already succeeded
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });
  });

  describe('@SkipAuth()', () => {
    it('returns true when isPublic metadata is true', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: string) => {
        if (key === 'isPublic') return true;
        return false;
      });
      const ctx = mockContext();

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      expect(mockUsersService.findByAuth0Sub).not.toHaveBeenCalled();
    });
  });

  describe('missing JWT payload', () => {
    it('throws UnauthorizedException when user is not found and AllowNewUser is false', async () => {
      // Spy on the PassportAuthGuard's canActivate (the parent) to simulate a valid JWT
      // that doesn't match any user in the DB
      const PassportAuthGuard = Object.getPrototypeOf(AuthGuard);
      vi.spyOn(PassportAuthGuard.prototype, 'canActivate').mockImplementation(async (ctx: ExecutionContext) => {
        // Simulate what passport does: set user from JWT payload, but user is not in our DB
        const req = ctx.switchToHttp().getRequest();
        req.user = { sub: 'auth0|123' }; // Valid JWT payload, but no matching user in DB
        return true;
      });

      const ctx = mockContext({
        user: null,
        jwtPayload: { sub: 'auth0|123' },
      });
      mockUsersService.findByAuth0Sub.mockResolvedValue(null);

      await expect(guard.canActivate(ctx)).rejects.toThrow('User not found — please sync first');
    });
  });
});
