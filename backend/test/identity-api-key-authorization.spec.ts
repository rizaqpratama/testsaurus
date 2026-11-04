import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { CreateApiKeyController } from '../src/identity/features/create-api-key/create-api-key.controller';
import { CreateApiKeyUseCase } from '../src/identity/features/create-api-key/create-api-key.use-case';
import { ListApiKeysController } from '../src/identity/features/list-api-keys/list-api-keys.controller';
import { ListApiKeysUseCase } from '../src/identity/features/list-api-keys/list-api-keys.use-case';
import { RevokeApiKeyController } from '../src/identity/features/revoke-api-key/revoke-api-key.controller';
import { RevokeApiKeyUseCase } from '../src/identity/features/revoke-api-key/revoke-api-key.use-case';
import { ApiKeyIssuer } from '../src/identity/features/create-api-key/api-key-issuer';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { IdentityPrincipal as User } from '../src/identity/public/identity.types';
import { Scope } from '../src/identity/public/scopes';

const mockUser = { id: 5, email: 't@t.com', name: 'Test', auth0Sub: 'auth0|123', isSuperAdmin: false } as unknown as User;

const mockKey = (overrides: Partial<Record<string, unknown>> = {}) => ({
  id: 1,
  keyPrefix: 'tstsk_live_abc',
  name: 'CI Key',
  scopes: ['READ_TEST_CASES'],
  projectIds: null,
  expiresAt: null,
  lastUsedAt: null,
  createdAt: new Date().toISOString(),
  ...overrides,
} as const);

describe('ApiKeyController', () => {
  let controller: any;
  let createOperation: CreateApiKeyUseCase;
  let service: { generate: vi.Mock; listForUser: vi.Mock; revoke: vi.Mock };
  let usersService: { getUserEffectiveScopes: vi.Mock; getUserProjectIds: vi.Mock };

  beforeEach(async () => {
    service = {
      generate: vi.fn(),
      listForUser: vi.fn(),
      revoke: vi.fn(),
    };
    usersService = {
      getUserEffectiveScopes: vi.fn().mockResolvedValue(new Set([Scope.READ_TEST_CASES, Scope.WRITE_TEST_CASES, Scope.READ_TEST_RUNS])),
      getUserProjectIds: vi.fn().mockResolvedValue([5]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CreateApiKeyController, ListApiKeysController, RevokeApiKeyController],
      providers: [CreateApiKeyUseCase, 
        { provide: ApiKeyIssuer, useValue: service },
        { provide: IdentityFacade, useValue: usersService },
        { provide: ListApiKeysUseCase, useValue: { execute: ({ userId }) => service.listForUser(userId) } },
        { provide: RevokeApiKeyUseCase, useValue: { execute: ({ id, userId }) => service.revoke(id, userId) } },
      ],
    }).compile();

    createOperation = module.get(CreateApiKeyUseCase);
    controller = { create: (dto, req) => module.get(CreateApiKeyController).create(dto, req), list: (req) => module.get(ListApiKeysController).list(req), revoke: (id, req) => module.get(RevokeApiKeyController).revoke(id, req) };
  });

  describe('POST /users/me/api-keys', () => {
    it('returns plainKey only on creation, defaulting projectIds to the caller\'s memberships', async () => {
      const plainKey = 'tstsk_live_' + 'a'.repeat(32);
      const key = mockKey();
      service.generate.mockResolvedValue({ plainKey, key });

      const result = await controller.create({ name: 'CI Key' } as any, { user: mockUser } as any);

      expect(result.plainKey).toBe(plainKey);
      expect(result.key).toEqual(key);
      expect(service.generate).toHaveBeenCalledWith(5, { name: 'CI Key', projectIds: [5] });
    });

    it('passes all DTO fields to service, with projectIds defaulted to memberships', async () => {
      const dto = { name: 'my key', scopes: ['READ_TEST_CASES'] as any, expiresInDays: 90 };
      service.generate.mockResolvedValue({ plainKey: 'tstsk_live_' + 'b'.repeat(32), key: mockKey() });

      await controller.create(dto as any, { user: mockUser } as any);

      expect(service.generate).toHaveBeenCalledWith(5, { ...dto, projectIds: [5] });
    });

    it('rejects scopes the user does not have', async () => {
      const dto = { name: 'my key', scopes: [Scope.AI_CHAT] as any };

      await expect(controller.create(dto as any, { user: mockUser } as any)).rejects.toThrow(ForbiddenException);
    });

    it('allows super admin to assign any scope and any projectIds without a membership check', async () => {
      const superAdmin = { ...mockUser, isSuperAdmin: true } as unknown as User;
      const dto = { name: 'my key', scopes: [Scope.AI_CHAT, Scope.MANAGE_PROJECT_BACKUPS] as any, projectIds: [1, 2, 3] };
      service.generate.mockResolvedValue({ plainKey: 'tstsk_live_' + 'c'.repeat(32), key: mockKey() });

      await controller.create(dto as any, { user: superAdmin } as any);

      expect(usersService.getUserEffectiveScopes).not.toHaveBeenCalled();
      expect(usersService.getUserProjectIds).not.toHaveBeenCalled();
      expect(service.generate).toHaveBeenCalledWith(5, dto);
    });

    it('skips scope validation when no scopes provided (uses defaults)', async () => {
      service.generate.mockResolvedValue({ plainKey: 'tstsk_live_' + 'd'.repeat(32), key: mockKey() });

      await controller.create({ name: 'CI Key' } as any, { user: mockUser } as any);

      expect(usersService.getUserEffectiveScopes).not.toHaveBeenCalled();
    });

    it('allows projectIds that are a subset of the caller\'s memberships', async () => {
      usersService.getUserProjectIds.mockResolvedValue([5, 7, 9]);
      const dto = { name: 'my key', projectIds: [5, 9] };
      service.generate.mockResolvedValue({ plainKey: 'tstsk_live_' + 'e'.repeat(32), key: mockKey() });

      await controller.create(dto as any, { user: mockUser } as any);

      expect(service.generate).toHaveBeenCalledWith(5, dto);
    });

    it('rejects projectIds the caller is not a member of', async () => {
      usersService.getUserProjectIds.mockResolvedValue([5]);
      const dto = { name: 'my key', projectIds: [5, 1, 2] };

      await expect(controller.create(dto as any, { user: mockUser } as any)).rejects.toThrow(ForbiddenException);
      expect(service.generate).not.toHaveBeenCalled();
    });

    it('honors an explicit empty projectIds array as "deny all" instead of defaulting to memberships', async () => {
      usersService.getUserProjectIds.mockResolvedValue([5, 7]);
      const dto = { name: 'locked-down key', projectIds: [] };
      service.generate.mockResolvedValue({ plainKey: 'tstsk_live_' + 'f'.repeat(32), key: mockKey() });

      await controller.create(dto as any, { user: mockUser } as any);

      expect(service.generate).toHaveBeenCalledWith(5, dto);
    });

    it('treats an explicit null projectIds the same as omitted, defaulting to memberships', async () => {
      usersService.getUserProjectIds.mockResolvedValue([5, 7]);
      const dto = { name: 'my key', projectIds: null };
      service.generate.mockResolvedValue({ plainKey: 'tstsk_live_' + 'g'.repeat(32), key: mockKey() });

      await controller.create(dto as any, { user: mockUser } as any);

      expect(service.generate).toHaveBeenCalledWith(5, { name: 'my key', projectIds: [5, 7] });
    });

    it('logs a warning when scopes are rejected', async () => {
      const warnSpy = vi.spyOn((createOperation as any).logger, 'warn');
      const dto = { name: 'my key', scopes: [Scope.AI_CHAT] as any };

      await expect(controller.create(dto as any, { user: mockUser } as any)).rejects.toThrow(ForbiddenException);

      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('unauthorized scope'));
    });

    it('logs a warning when projectIds are rejected', async () => {
      usersService.getUserProjectIds.mockResolvedValue([5]);
      const warnSpy = vi.spyOn((createOperation as any).logger, 'warn');
      const dto = { name: 'my key', projectIds: [5, 1, 2] };

      await expect(controller.create(dto as any, { user: mockUser } as any)).rejects.toThrow(ForbiddenException);

      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('unauthorized project'));
    });
  });

  describe('GET /users/me/api-keys', () => {
    it('returns all keys for the user', async () => {
      const keys = [mockKey({ id: 1 }), mockKey({ id: 2 })];
      service.listForUser.mockResolvedValue(keys);

      const result = await controller.list({ user: mockUser } as any);

      expect(result).toHaveLength(2);
      expect(service.listForUser).toHaveBeenCalledWith(5);
    });

    it('returns empty array when no keys exist', async () => {
      service.listForUser.mockResolvedValue([]);

      const result = await controller.list({ user: mockUser } as any);

      expect(result).toEqual([]);
    });
  });

  describe('DELETE /users/me/api-keys/:id', () => {
    it('revokes the key owned by the authenticated user', async () => {
      service.revoke.mockResolvedValue(undefined);

      await controller.revoke(1, { user: mockUser } as any);

      expect(service.revoke).toHaveBeenCalledWith(1, 5);
    });

    it('propagates NotFoundException when key not found', async () => {
      service.revoke.mockRejectedValue(new NotFoundException('API key not found'));

      await expect(controller.revoke(999, { user: mockUser } as any)).rejects.toThrow(NotFoundException);
    });

    it('propagates NotFoundException when user does not own the key', async () => {
      service.revoke.mockRejectedValue(new NotFoundException('API key not found'));

      await expect(controller.revoke(1, { user: { ...mockUser, id: 99 } as any } as any)).rejects.toThrow(NotFoundException);
    });
  });
});
