import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ApiKeyIssuer } from '../src/identity/features/create-api-key/api-key-issuer';
import { ValidateApiKeyUseCase } from '../src/identity/features/validate-api-key/validate-api-key.use-case';
import { ListApiKeysUseCase } from '../src/identity/features/list-api-keys/list-api-keys.use-case';
import { RevokeApiKeyUseCase } from '../src/identity/features/revoke-api-key/revoke-api-key.use-case';
import { ApiKeyUsageTracker } from '../src/identity/domain/api-key-usage-tracker';
import { SecretHashingService } from '../src/platform/public/secret-hashing.service';
import { ApiKey } from '../src/identity/domain/api-key.entity';
import { Scope } from '../src/identity/public/scopes';

interface MockRepo {
  save: vi.Mock;
  create: vi.Mock;
  findOne: vi.Mock;
  find: vi.Mock;
  remove: vi.Mock;
  createQueryBuilder: vi.Mock;
}

const makeMockRepo = (): MockRepo => {
  const repo = {
    save: vi.fn(),
    create: vi.fn((data: any) => data),
    findOne: vi.fn(),
    find: vi.fn(),
    remove: vi.fn(),
    createQueryBuilder: vi.fn(() => ({
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      whereInIds: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({}),
      addSelect: vi.fn().mockReturnThis(),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue(null),
    })),
  } as MockRepo;
  return repo;
};

describe('Identity API-key persistence and lifecycle', () => {
  let service: any;
  let hashing: SecretHashingService;
  let repo: MockRepo;

  beforeEach(async () => {
    repo = makeMockRepo();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ApiKeyIssuer, ValidateApiKeyUseCase, ListApiKeysUseCase, RevokeApiKeyUseCase, ApiKeyUsageTracker, SecretHashingService,
        { provide: getRepositoryToken(ApiKey), useValue: repo },
      ],
    }).compile();

    hashing = module.get(SecretHashingService);
    service = {
      generate: (userId: number, dto: any) => module.get(ApiKeyIssuer).generate(userId, dto),
      validate: (rawKey: string) => module.get(ValidateApiKeyUseCase).execute({ rawKey }),
      listForUser: (userId: number) => module.get(ListApiKeysUseCase).execute({ userId }),
      revoke: (id: number, userId: number) => module.get(RevokeApiKeyUseCase).execute({ id, userId }),
      onModuleDestroy: () => module.get(ApiKeyUsageTracker).onModuleDestroy(),
      log: (module.get(ValidateApiKeyUseCase) as any).log,
    };
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    service.onModuleDestroy();
  });

  const mockValidateQueryResult = (value: any) => {
    repo.createQueryBuilder.mockReturnValue({
      addSelect: vi.fn().mockReturnThis(),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue(value),
    });
  };

  describe('generate()', () => {
    it('should generate a key with tstsk_live_ prefix and 32 hex chars', async () => {
      vi.spyOn(hashing, 'hash').mockResolvedValue('hashed-key');
      repo.save.mockImplementation((entity) => Promise.resolve({ ...entity, id: 1, createdAt: new Date(), lastUsedAt: null, expiresAt: null }));

      const result = await service.generate(5, { name: 'test key' });

      expect(result.plainKey).toMatch(/^tstsk_live_[a-f0-9]{32}$/);
      expect(result.key.keyPrefix).toBe(result.plainKey.substring(0, 16));
    });

    it('should default scopes to WRITE_TEST_CASES + READ_TEST_RUNS when none provided', async () => {
      vi.spyOn(hashing, 'hash').mockResolvedValue('hashed-key');
      let savedData: any;
      repo.save.mockImplementation((entity) => { savedData = entity; return Promise.resolve({ ...entity, id: 1, createdAt: new Date(), lastUsedAt: null, expiresAt: null }); });

      await service.generate(5, { name: 'test' });

      expect(savedData.scopes).toEqual([Scope.WRITE_TEST_CASES, Scope.READ_TEST_RUNS]);
    });

    it('should use provided scopes when given', async () => {
      vi.spyOn(hashing, 'hash').mockResolvedValue('hashed-key');
      let savedData: any;
      repo.save.mockImplementation((entity) => { savedData = entity; return Promise.resolve({ ...entity, id: 1, createdAt: new Date(), lastUsedAt: null, expiresAt: null }); });

      await service.generate(5, { name: 'test', scopes: [Scope.READ_TEST_CASES] });

      expect(savedData.scopes).toEqual([Scope.READ_TEST_CASES]);
    });

    it('should set expiry date when expiresInDays is provided', async () => {
      vi.spyOn(hashing, 'hash').mockResolvedValue('hashed-key');
      let savedData: any;
      repo.save.mockImplementation((entity) => { savedData = entity; return Promise.resolve({ ...entity, id: 1, createdAt: new Date(), lastUsedAt: null }); });

      await service.generate(5, { name: 'test', expiresInDays: 30 });

      expect(savedData.expiresAt).toBeInstanceOf(Date);
      const diff = savedData.expiresAt.getTime() - Date.now();
      expect(diff).toBeGreaterThan(29 * 86_400_000);
      expect(diff).toBeLessThan(31 * 86_400_000);
    });
  });

  describe('validate()', () => {
    it('should return null for keys that do not start with the correct prefix', async () => {
      const result = await service.validate('invalid_key_no_prefix');
      expect(result).toBeNull();
    });

    it('should return null for empty string', async () => {
      const result = await service.validate('');
      expect(result).toBeNull();
    });

    it('should return null when key is not found in DB', async () => {
      mockValidateQueryResult(null);

      const result = await service.validate('tstsk_live_abc12345xxxxxxxxxxxxxxxx');

      expect(result).toBeNull();
    });

    it('should return null when key has expired', async () => {
      mockValidateQueryResult({
        id: 1,
        keyPrefix: 'tstsk_live_abc12345',
        keyHash: 'hash',
        user: { id: 5 },
        expiresAt: new Date(Date.now() - 86_400_000),
      });

      const result = await service.validate('tstsk_live_abc12345xxxxxxxxxxxxxxxx');

      expect(result).toBeNull();
    });

    it('should return null when key exists but linked user is missing', async () => {
      const warnSpy = vi
        .spyOn((service as any).log, 'warn')
        .mockImplementation(() => undefined);
      mockValidateQueryResult({
        id: 9,
        keyPrefix: 'tstsk_live_abc12345',
        keyHash: 'hash',
        user: null,
        expiresAt: null,
      });

      const result = await service.validate('tstsk_live_abc12345xxxxxxxxxxxxxxxx');

      expect(result).toBeNull();
      expect(warnSpy).toHaveBeenCalled();
    });

    it('should return null when key exists but keyHash is missing', async () => {
      const warnSpy = vi
        .spyOn((service as any).log, 'warn')
        .mockImplementation(() => undefined);
      mockValidateQueryResult({
        id: 10,
        keyPrefix: 'tstsk_live_abc12345',
        keyHash: undefined,
        user: { id: 5 },
        expiresAt: null,
      });

      const result = await service.validate('tstsk_live_abc12345xxxxxxxxxxxxxxxx');

      expect(result).toBeNull();
      expect(warnSpy).toHaveBeenCalled();
    });

    it('should return null when bcrypt compare fails', async () => {
      vi.spyOn(hashing, 'compare').mockResolvedValue(false);
      mockValidateQueryResult({
        id: 1,
        keyPrefix: 'tstsk_live_abc12345',
        keyHash: 'hashed-key',
        user: { id: 5 },
        expiresAt: null,
      });

      const result = await service.validate('tstsk_live_abc12345xxxxxxxxxxxxxxxx');

      expect(result).toBeNull();
    });

    it('should return the key when validation succeeds', async () => {
      vi.spyOn(hashing, 'compare').mockResolvedValue(true);
      const user = { id: 5, email: 't@t.com', name: 'T', auth0Sub: 'auth0', isSuperAdmin: false };
      mockValidateQueryResult({
        id: 1,
        keyPrefix: 'tstsk_live_abc12345',
        keyHash: 'hashed-key',
        user,
        expiresAt: null,
      });

      const result = await service.validate('tstsk_live_abc12345xxxxxxxxxxxxxxxx');

      expect(result).not.toBeNull();
      expect(result!.user.id).toBe(5);
    });
  });

  describe('revoke()', () => {
    it('should delete the key when found and owned by user', async () => {
      repo.findOne.mockResolvedValue({ id: 1, userId: 5 });
      repo.remove.mockResolvedValue(undefined);

      await service.revoke(1, 5);

      expect(repo.remove).toHaveBeenCalledWith({ id: 1, userId: 5 });
    });

    it('should throw NotFoundException when key does not exist', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.revoke(999, 5)).rejects.toThrow('API key not found');
    });

    it('should throw NotFoundException when user does not own the key', async () => {
      // findOne with { where: { id: 1, userId: 5 } } → DB has { id: 1, userId: 99 } → no match → null
      repo.findOne.mockImplementation((opts: any) => {
        if (opts?.where?.userId !== 5) return Promise.resolve({ id: 1, userId: opts?.where?.userId ?? 99 });
        return Promise.resolve(null);
      });

      await expect(service.revoke(1, 5)).rejects.toThrow('API key not found');
    });
  });

  describe('listForUser()', () => {
    it('should return keys ordered by createdAt DESC, never including hash', async () => {
      const keys = [
        { id: 2, keyPrefix: 'tstsk_live_bcd', name: 'key 2', scopes: [], projectIds: null, expiresAt: null, lastUsedAt: null, createdAt: new Date('2025-01-02') },
        { id: 1, keyPrefix: 'tstsk_live_abc', name: 'key 1', scopes: [Scope.READ_TEST_CASES], projectIds: null, expiresAt: null, lastUsedAt: null, createdAt: new Date('2025-01-01') },
      ];
      repo.find.mockResolvedValue(keys);

      const result = await service.listForUser(5);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe(2);
      expect(result[1].id).toBe(1);
      // Hash should never appear in response
      expect(JSON.stringify(result)).not.toContain('keyHash');
    });
  });

  describe('onModuleDestroy() flush', () => {
    it('should flush dirty lastUsedAt entries to DB on destroy', async () => {
      vi.spyOn(hashing, 'compare').mockResolvedValue(true);
      const user = { id: 5, email: 't@t.com', name: 'T', auth0Sub: 'auth0', isSuperAdmin: false };
      mockValidateQueryResult({
        id: 1,
        keyPrefix: 'tstsk_live_abc12345',
        keyHash: 'hashed-key',
        user,
        expiresAt: null,
      });

      // Touch the key to mark it dirty
      await service.validate('tstsk_live_abc12345xxxxxxxxxxxxxxxx');

      // Spy on createQueryBuilder to intercept the call made by flushDirtyKeys
      const executeSpy = vi.fn();
      vi.spyOn(repo, 'createQueryBuilder').mockReturnValue({
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        whereInIds: vi.fn().mockReturnThis(),
        execute: executeSpy,
      } as any);

      service.onModuleDestroy();

      expect(executeSpy).toHaveBeenCalled();
    });
  });
});
