import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ApiKeyController } from './api-key.controller';
import { ApiKeyService } from './api-key.service';
import { User } from './user.entity';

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
  let controller: ApiKeyController;
  let service: { generate: jest.Mock; listForUser: jest.Mock; revoke: jest.Mock };

  beforeEach(async () => {
    service = {
      generate: jest.fn(),
      listForUser: jest.fn(),
      revoke: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ApiKeyController],
      providers: [{ provide: ApiKeyService, useValue: service }],
    }).compile();

    controller = module.get<ApiKeyController>(ApiKeyController);
  });

  describe('POST /users/me/api-keys', () => {
    it('returns plainKey only on creation', async () => {
      const plainKey = 'tstsk_live_' + 'a'.repeat(32);
      const key = mockKey();
      service.generate.mockResolvedValue({ plainKey, key });

      const result = await controller.create({ name: 'CI Key' } as any, { user: mockUser } as any);

      expect(result.plainKey).toBe(plainKey);
      expect(result.key).toEqual(key);
      expect(service.generate).toHaveBeenCalledWith(5, { name: 'CI Key' });
    });

    it('passes all DTO fields to service', async () => {
      const dto = { name: 'my key', scopes: ['READ_TEST_CASES'] as any, expiresInDays: 90 };
      service.generate.mockResolvedValue({ plainKey: 'tstsk_live_' + 'b'.repeat(32), key: mockKey() });

      await controller.create(dto as any, { user: mockUser } as any);

      expect(service.generate).toHaveBeenCalledWith(5, dto);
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
