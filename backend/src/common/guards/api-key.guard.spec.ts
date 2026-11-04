import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { ApiKeyGuard, API_KEY_AUTH_FLAG, API_KEY_REQUEST_KEY } from '../../identity/public/api-key.guard';
import { ValidateApiKeyUseCase } from '../../identity/features/validate-api-key/validate-api-key.use-case';
import { IdentityPrincipal as User } from '../../identity/public/identity.types';

const mockContext = (
  headers: Record<string, string | string[]> = {},
): ExecutionContext => {
  const req = { headers, user: undefined as any, jwtPayload: undefined as any };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as ExecutionContext;
};

describe('ApiKeyGuard', () => {
  let guard: ApiKeyGuard;
  let validateSpy: vi.SpyInstance;

  const mockApiKey = {
    id: 1,
    keyPrefix: 'tstsk_live_abc',
    name: 'test key',
    userId: 5,
    scopes: ['READ_TEST_CASES'],
    projectIds: null,
    expiresAt: null,
    lastUsedAt: null,
    createdAt: new Date(),
    user: { id: 5, email: 't@t.com', name: 'Test', auth0Sub: 'auth0|123', isSuperAdmin: false } as User,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ApiKeyGuard,
        Reflector,
        {
          provide: ValidateApiKeyUseCase,
          useValue: {
            execute: vi.fn(),
          },
        },
      ],
    }).compile();

    guard = module.get<ApiKeyGuard>(ApiKeyGuard);
    validateSpy = vi.spyOn(module.get(ValidateApiKeyUseCase), 'execute');
  });

  describe('canActivate()', () => {
    it('should return true (pass through) when no X-API-Key header is present', async () => {
      const ctx = mockContext({});
      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
      expect(validateSpy).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedException when X-API-Key is present but invalid', async () => {
      const ctx = mockContext({ 'x-api-key': 'tstsk_live_invalid' });
      validateSpy.mockResolvedValue(null);

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    });

    it('should attach user, set apiKeyAuth flag, and return true when key is valid', async () => {
      const ctx = mockContext({ 'x-api-key': 'tstsk_live_abc12345xxxxxxxxxxxxxxxx' });
      validateSpy.mockResolvedValue(mockApiKey);

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      expect(validateSpy).toHaveBeenCalledWith({ rawKey: 'tstsk_live_abc12345xxxxxxxxxxxxxxxx' });
      const req = ctx.switchToHttp().getRequest();
      expect(req.user).toBe(mockApiKey.user);
      expect((req as any)[API_KEY_AUTH_FLAG]).toBe(true);
      expect((req as any)[API_KEY_REQUEST_KEY]).toBe(mockApiKey);
    });

    it('should normalize header key to lowercase', async () => {
      const ctx = mockContext({ 'x-api-key': 'tstsk_live_validkey' });
      validateSpy.mockResolvedValue(mockApiKey);

      await guard.canActivate(ctx);
      expect(validateSpy).toHaveBeenCalledWith({ rawKey: 'tstsk_live_validkey' });
    });

    it('should accept x-api-key header as string array and use first non-empty value', async () => {
      const ctx = mockContext({
        'x-api-key': ['', '  ', 'tstsk_live_array_key', 'tstsk_live_other'],
      });
      validateSpy.mockResolvedValue(mockApiKey);

      await guard.canActivate(ctx);
      expect(validateSpy).toHaveBeenCalledWith({ rawKey: 'tstsk_live_array_key' });
    });
  });
});
