# Encrypted user integration tokens — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Encrypt all 5 user integration tokens (Jira, Confluence, Bamboo, Cucumber, GitHub) at rest with AES-256-GCM, using one master key with HKDF-derived per-integration subkeys, migrating existing plaintext transparently on boot.

**Architecture:** New `IntegrationCredentialsCryptoService` under `backend/src/common/crypto/` handles encrypt/decrypt with `v1:`-prefixed ciphertext and legacy-plaintext passthrough. `UsersService` gains 3 new resolvers (`resolveJiraCredentials`, `resolveConfluenceCredentials`, `resolveCucumberCredentials`, `resolveGithubToken`) that decrypt on read; the existing `resolveBambooCredentials` gains decrypt. All 5 `update*Settings` methods encrypt on write. `onModuleInit` runs a synchronous migration scan with fail-closed key-absence policy.

**Tech Stack:** NestJS 11, TypeORM, Node.js 24 `crypto.hkdfSync` / `aes-256-gcm`, Vitest, `INTEGRATION_TOKENS_MASTER_KEY` env var.

**Spec:** `docs/superpowers/specs/2026-06-22-encrypted-integration-tokens-design.md`

**Prerequisite:** The uncommitted GitHub PAT migration (migrations `1760600000000`–`1760600000002`, `githubToken` column, `UpdateGithubSettingsDto`, etc.) must already be in the working tree. This plan builds on top of it.

---

## File map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/common/crypto/integration-credentials-crypto.service.ts` | **Create** | AES-256-GCM encrypt/decrypt with HKDF subkeys, `v1:` prefix, legacy passthrough |
| `backend/src/common/crypto/integration-credentials-crypto.service.spec.ts` | **Create** | Unit tests for crypto service |
| `backend/src/users/users.module.ts` | Modify | Register `IntegrationCredentialsCryptoService` as provider |
| `backend/src/users/users.service.ts` | Modify | Add resolvers, encrypt on write, boot scan, inject crypto service |
| `backend/src/users/users.service.spec.ts` | Modify | Tests for resolvers, encrypt-on-write, boot scan |
| `backend/src/users/user.entity.ts` | Modify | Doc comments on token columns |
| `backend/src/ai-generation/ai-generation.controller.ts` | Modify | Use `resolveJiraCredentials` |
| `backend/src/ai-chat/ai-chat.service.ts` | Modify | Use `resolveJiraCredentials` |
| `backend/src/cucumber-import/cucumber-import.service.ts` | Modify | Use `resolveCucumberCredentials` |
| `backend/src/cucumber-import/cucumber-import.service.spec.ts` | Modify | Update mock |
| `backend/src/product-knowledge/product-knowledge.controller.ts` | Modify | Use `resolveConfluenceCredentials` (×2) |
| `backend/src/test-runs/test-runs.service.ts` | Modify | Use `resolveJiraCredentials` + `resolveGithubToken` (×3 call sites) |
| `backend/src/test-runs/test-runs.service.spec.ts` | Modify | Update mocks |
| `.env.example` | Modify | Add `INTEGRATION_TOKENS_MASTER_KEY` |
| `backend/.env.example` | Modify | Add `INTEGRATION_TOKENS_MASTER_KEY` |

---

## Task 1: Create `IntegrationCredentialsCryptoService`

**Files:**
- Create: `backend/src/common/crypto/integration-credentials-crypto.service.ts`
- Test: `backend/src/common/crypto/integration-credentials-crypto.service.spec.ts`

- [ ] **Step 1: Write the failing test**

Create `backend/src/common/crypto/integration-credentials-crypto.service.spec.ts`:

```typescript
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import {
  IntegrationCredentialsCryptoService,
  IntegrationId,
} from './integration-credentials-crypto.service';

const VALID_KEY = Buffer.alloc(32, 7).toString('base64');
const INTEGRATIONS: IntegrationId[] = ['jira', 'confluence', 'bamboo', 'cucumber', 'github'];

describe('IntegrationCredentialsCryptoService', () => {
  let service: IntegrationCredentialsCryptoService;

  async function makeService(key: string | undefined): Promise<IntegrationCredentialsCryptoService> {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IntegrationCredentialsCryptoService,
        { provide: ConfigService, useValue: { get: vi.fn().mockReturnValue(key) } },
      ],
    }).compile();
    return module.get(IntegrationCredentialsCryptoService);
  }

  beforeEach(async () => {
    service = await makeService(VALID_KEY);
  });

  describe('round-trip', () => {
    for (const id of INTEGRATIONS) {
      it(`encrypt then decrypt returns original plaintext for ${id}`, () => {
        const plaintext = 'ghp_secret-token-12345';
        const enc = service.encrypt(id, plaintext);
        expect(enc.startsWith('v1:')).toBe(true);
        expect(service.decrypt(id, enc)).toBe(plaintext);
      });
    }
  });

  describe('subkey isolation', () => {
    it('ciphertext encrypted with jira subkey cannot be decrypted with github subkey', () => {
      const enc = service.encrypt('jira', 'my-jira-token');
      expect(() => service.decrypt('github', enc)).toThrow();
    });

    it('ciphertext encrypted with confluence subkey cannot be decrypted with bamboo subkey', () => {
      const enc = service.encrypt('confluence', 'my-confluence-token');
      expect(() => service.decrypt('bamboo', enc)).toThrow();
    });
  });

  describe('isEncrypted()', () => {
    it('returns true for v1:-prefixed values', () => {
      const enc = service.encrypt('jira', 'x');
      expect(service.isEncrypted(enc)).toBe(true);
    });

    it('returns false for plaintext values', () => {
      expect(service.isEncrypted('ghp_plain_token')).toBe(false);
    });

    it('returns false for null/undefined', () => {
      expect(service.isEncrypted(null)).toBe(false);
      expect(service.isEncrypted(undefined)).toBe(false);
    });
  });

  describe('legacy plaintext passthrough', () => {
    it('decrypt returns plaintext unchanged when value has no v1: prefix', () => {
      const legacy = 'old-plaintext-token';
      expect(service.decrypt('jira', legacy)).toBe(legacy);
    });
  });

  describe('assertReady()', () => {
    it('throws ServiceUnavailableException when key is not set', async () => {
      const noKeyService = await makeService(undefined);
      expect(() => noKeyService.assertReady()).toThrow(ServiceUnavailableException);
    });

    it('does not throw when key is set', () => {
      expect(() => service.assertReady()).not.toThrow();
    });
  });

  describe('isReady()', () => {
    it('returns true when key is set', () => {
      expect(service.isReady()).toBe(true);
    });

    it('returns false when key is not set', async () => {
      const noKeyService = await makeService(undefined);
      expect(noKeyService.isReady()).toBe(false);
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/common/crypto/integration-credentials-crypto.service.spec.ts`
Expected: FAIL — module not found / import error.

- [ ] **Step 3: Write the implementation**

Create `backend/src/common/crypto/integration-credentials-crypto.service.ts`:

```typescript
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  scryptSync,
} from 'crypto';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type IntegrationId = 'jira' | 'confluence' | 'bamboo' | 'cucumber' | 'github';

const VERSION_PREFIX = 'v1:';
const INFO_PREFIX = 'testsaurus-integration-';

@Injectable()
export class IntegrationCredentialsCryptoService {
  private readonly logger = new Logger(IntegrationCredentialsCryptoService.name);
  private readonly masterKey: Buffer | null;

  constructor(private readonly config: ConfigService) {
    const raw = this.config.get<string>('INTEGRATION_TOKENS_MASTER_KEY');
    if (!raw?.trim()) {
      this.masterKey = null;
      this.logger.warn(
        'INTEGRATION_TOKENS_MASTER_KEY not set — integration token encryption disabled',
      );
      return;
    }
    try {
      const b = Buffer.from(raw, 'base64');
      if (b.length === 32) {
        this.masterKey = b;
        return;
      }
    } catch {
      /* fall through to scrypt */
    }
    this.masterKey = scryptSync(raw, 'testsaurus-integration-cred-salt', 32);
  }

  assertReady(): void {
    if (!this.masterKey) {
      throw new ServiceUnavailableException(
        'INTEGRATION_TOKENS_MASTER_KEY is required to encrypt or decrypt integration tokens',
      );
    }
  }

  isReady(): boolean {
    return this.masterKey !== null;
  }

  isEncrypted(value: string | null | undefined): boolean {
    return !!value && value.startsWith(VERSION_PREFIX);
  }

  encrypt(integration: IntegrationId, plaintext: string): string {
    this.assertReady();
    const subkey = this.deriveSubkey(integration);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', subkey, iv);
    const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return VERSION_PREFIX + Buffer.concat([iv, tag, enc]).toString('base64');
  }

  decrypt(integration: IntegrationId, value: string): string {
    if (!this.isEncrypted(value)) return value;
    this.assertReady();
    const subkey = this.deriveSubkey(integration);
    const buf = Buffer.from(value.slice(VERSION_PREFIX.length), 'base64');
    if (buf.length < 28) throw new Error('Invalid encrypted payload');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', subkey, iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return dec.toString('utf8');
  }

  private deriveSubkey(integration: IntegrationId): Buffer {
    const info = Buffer.from(INFO_PREFIX + integration, 'utf8');
    return Buffer.from(hkdfSync('sha256', this.masterKey!, null, info, 32));
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/common/crypto/integration-credentials-crypto.service.spec.ts`
Expected: PASS — all tests green.

- [ ] **Step 5: Commit**

```bash
git add backend/src/common/crypto/integration-credentials-crypto.service.ts backend/src/common/crypto/integration-credentials-crypto.service.spec.ts
git commit -m "feat: add IntegrationCredentialsCryptoService with HKDF-derived per-integration AES-256-GCM keys"
```

---

## Task 2: Wire crypto service into UsersModule and add resolvers

**Files:**
- Modify: `backend/src/users/users.module.ts`
- Modify: `backend/src/users/users.service.ts` (constructor injection + 4 new resolvers + decrypt in existing `resolveBambooCredentials`)
- Modify: `backend/src/users/users.service.spec.ts` (add crypto mock + resolver tests)

- [ ] **Step 1: Write failing tests for the 4 new resolvers + updated Bamboo resolver**

Add to `backend/src/users/users.service.spec.ts`, inside the `describe('UsersService', ...)` block, after the existing `resolveBambooCredentials` describe block. Also add the crypto mock to `beforeEach`.

First, update `beforeEach` to inject the crypto service mock. Find the line:

```typescript
    const config = { get: vi.fn().mockReturnValue(undefined) };
```

Replace with:

```typescript
    const config = { get: vi.fn().mockReturnValue(undefined) };
    const integrationCrypto = {
      encrypt: vi.fn((_: string, p: string) => `v1:enc(${p})`),
      decrypt: vi.fn((_: string, v: string) => (v.startsWith('v1:') ? v.slice(4, -1) : v)),
      isEncrypted: vi.fn((v: string) => v?.startsWith('v1:')),
      isReady: vi.fn().mockReturnValue(true),
      assertReady: vi.fn(),
    };
```

Then in the `providers` array of `Test.createTestingModule`, add after the `ConfigService` provider:

```typescript
        { provide: IntegrationCredentialsCryptoService, useValue: integrationCrypto },
```

And add the import at the top:

```typescript
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
```

Now add the test blocks after the existing `describe('resolveBambooCredentials()')` block:

```typescript
  describe('resolveJiraCredentials()', () => {
    it('returns decrypted token, baseUrl, and email when jiraToken is set', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({
          ...mockUser(),
          jiraToken: 'v1:enc(my-jira-token)',
          jiraBaseUrl: 'https://jira.example.com',
        }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.resolveJiraCredentials(5);

      expect(result).toEqual({
        token: 'my-jira-token',
        baseUrl: 'https://jira.example.com',
        userEmail: 't@t.com',
      });
    });

    it('returns null when jiraToken is not set', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ ...mockUser(), jiraToken: null }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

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
  });
```

Also update the existing `resolveBambooCredentials` test "returns base URL and token when both are present" — the mock returns `'  pat-1  '` which is plaintext (no `v1:` prefix), so the passthrough in `decrypt` handles it. No change needed to that test since the mock `decrypt` returns the value unchanged for non-`v1:` input. But add one test that verifies decrypt is called:

```typescript
    it('decrypts bamboo token via integration crypto', async () => {
      const qb = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ ...mockUser(), bambooToken: 'v1:enc(pat-1)' }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);
      const configInstance = (service as any).config;
      configInstance.get = vi.fn().mockReturnValue('https://bamboo.example.com');

      const result = await service.resolveBambooCredentials(5);

      expect(integrationCrypto.decrypt).toHaveBeenCalledWith('bamboo', 'v1:enc(pat-1)');
      expect(result.token).toBe('pat-1');
    });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/users/users.service.spec.ts`
Expected: FAIL — `resolveJiraCredentials` / `resolveConfluenceCredentials` / `resolveCucumberCredentials` / `resolveGithubToken` do not exist; `IntegrationCredentialsCryptoService` not provided.

- [ ] **Step 3: Wire the crypto service into UsersModule**

Modify `backend/src/users/users.module.ts`:

```typescript
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity';
import { ProjectMember } from './project-member.entity';
import { ApiKey } from './api-key.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { ApiKeyService } from './api-key.service';
import { ApiKeyController } from './api-key.controller';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, ProjectMember, ApiKey])],
  controllers: [UsersController, ApiKeyController],
  providers: [UsersService, ApiKeyService, IntegrationCredentialsCryptoService],
  exports: [UsersService, ApiKeyService],
})
export class UsersModule {}
```

- [ ] **Step 4: Add resolvers to UsersService**

Modify `backend/src/users/users.service.ts`.

Add import at the top, after the existing imports:

```typescript
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
```

Add `IntegrationId` to the import if not already (it's exported from the same file — but since we import the service class, also import the type):

```typescript
import { IntegrationCredentialsCryptoService, IntegrationId } from '../common/crypto/integration-credentials-crypto.service';
```

Add to constructor parameters, after `@Inject(CACHE_MANAGER) private readonly cache: Cache,`:

```typescript
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
```

Now update the existing `resolveBambooCredentials` (around line 294). Find:

```typescript
  async resolveBambooCredentials(userId: number): Promise<{ baseUrl: string; token: string }> {
    const baseUrl = this.config.get<string>('BAMBOO_BASE_URL')?.trim() || '';
    if (!baseUrl) throw new BadRequestException('Bamboo is not configured by administrator.');

    const user = await this.loadUserWithBambooToken(userId);
    const token = user.bambooToken?.trim() || '';
    if (!token) throw new BadRequestException('Set Bamboo token in Settings -> Integrations.');
```

Replace with:

```typescript
  async resolveBambooCredentials(userId: number): Promise<{ baseUrl: string; token: string }> {
    const baseUrl = this.config.get<string>('BAMBOO_BASE_URL')?.trim() || '';
    if (!baseUrl) throw new BadRequestException('Bamboo is not configured by administrator.');

    const user = await this.loadUserWithBambooToken(userId);
    const token = user.bambooToken ? this.integrationCrypto.decrypt('bamboo', user.bambooToken).trim() : '';
    if (!token) throw new BadRequestException('Set Bamboo token in Settings -> Integrations.');
```

Now add the 4 new resolvers. Place them after `resolveBambooCredentials` (after line 303, before `getUserProjectRoles`):

```typescript
  async resolveJiraCredentials(userId: number): Promise<{ token: string; baseUrl: string | null; userEmail: string } | null> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.jiraToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.jiraToken) return null;
    const token = this.integrationCrypto.decrypt('jira', user.jiraToken).trim();
    if (!token) return null;
    return { token, baseUrl: user.jiraBaseUrl ?? null, userEmail: user.email };
  }

  async resolveConfluenceCredentials(userId: number): Promise<{ token: string; baseUrl: string; email: string | null } | null> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.confluenceToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.confluenceToken || !user.confluenceBaseUrl) return null;
    const token = this.integrationCrypto.decrypt('confluence', user.confluenceToken).trim();
    if (!token) return null;
    return { token, baseUrl: user.confluenceBaseUrl, email: user.confluenceEmail ?? null };
  }

  async resolveCucumberCredentials(userId: number): Promise<{ accessToken: string; clientId: string; uid: string } | null> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect(['u.cucumberAccessToken', 'u.cucumberClientId', 'u.cucumberUid'])
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.cucumberAccessToken || !user.cucumberClientId || !user.cucumberUid) return null;
    const accessToken = this.integrationCrypto.decrypt('cucumber', user.cucumberAccessToken).trim();
    if (!accessToken) return null;
    return { accessToken, clientId: user.cucumberClientId, uid: user.cucumberUid };
  }

  async resolveGithubToken(userId: number): Promise<string | null> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.githubToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.githubToken) return null;
    return this.integrationCrypto.decrypt('github', user.githubToken).trim() || null;
  }
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/users/users.service.spec.ts`
Expected: PASS — all resolver tests green, existing tests still pass (passthrough handles plaintext mock values).

- [ ] **Step 6: Commit**

```bash
git add backend/src/users/users.module.ts backend/src/users/users.service.ts backend/src/users/users.service.spec.ts
git commit -m "feat: add Jira/Confluence/Cucumber/GitHub credential resolvers with decrypt in UsersService"
```

---

## Task 3: Update all call-site files to use resolvers

This task updates 5 files so no consumer reads `user.XToken` directly. The `decrypt` passthrough ensures existing plaintext tokens still work — the system is not broken at any point.

**Files:**
- Modify: `backend/src/ai-generation/ai-generation.controller.ts:55-68`
- Modify: `backend/src/ai-chat/ai-chat.service.ts:1152-1164`
- Modify: `backend/src/test-runs/test-runs.service.ts:1599-1616` (Jira) and `:871-877` + `:1448-1462` (GitHub)
- Modify: `backend/src/cucumber-import/cucumber-import.service.ts:152-159`
- Modify: `backend/src/product-knowledge/product-knowledge.controller.ts:69-72` and `:110-113`
- Modify: `backend/src/test-runs/test-runs.service.spec.ts` (mock updates)
- Modify: `backend/src/cucumber-import/cucumber-import.service.spec.ts` (mock updates)

- [ ] **Step 1: Update `ai-generation.controller.ts`**

Find the `resolveJiraCreds` private method (lines 55-68):

```typescript
  private async resolveJiraCreds(
    userId?: number,
  ): Promise<{ token: string; baseUrl: string; userEmail?: string } | undefined> {
    if (!userId) return undefined;
    try {
      const user = await this.usersService.loadUserWithJiraToken(userId);
      if (user.jiraToken && user.jiraBaseUrl) {
        return { token: user.jiraToken, baseUrl: user.jiraBaseUrl, userEmail: user.email };
      }
    } catch {
      // user not found or no creds — fall through to env-var credentials
    }
    return undefined;
  }
```

Replace with:

```typescript
  private async resolveJiraCreds(
    userId?: number,
  ): Promise<{ token: string; baseUrl: string; userEmail?: string } | undefined> {
    if (!userId) return undefined;
    try {
      const creds = await this.usersService.resolveJiraCredentials(userId);
      if (creds && creds.baseUrl) {
        return { token: creds.token, baseUrl: creds.baseUrl, userEmail: creds.userEmail };
      }
    } catch {
      // user not found or no creds — fall through to env-var credentials
    }
    return undefined;
  }
```

- [ ] **Step 2: Update `ai-chat.service.ts`**

Find the `resolveJiraCreds` private method (lines 1152-1164):

```typescript
  private async resolveJiraCreds(
    userId: number,
  ): Promise<{ token: string; baseUrl: string; userEmail?: string } | undefined> {
    try {
      const user = await this.usersService.loadUserWithJiraToken(userId);
      if (user.jiraToken && user.jiraBaseUrl) {
        return { token: user.jiraToken, baseUrl: user.jiraBaseUrl, userEmail: user.email };
      }
    } catch {
      // fall through — user not found or no creds
    }
    return undefined;
  }
```

Replace with:

```typescript
  private async resolveJiraCreds(
    userId: number,
  ): Promise<{ token: string; baseUrl: string; userEmail?: string } | undefined> {
    try {
      const creds = await this.usersService.resolveJiraCredentials(userId);
      if (creds && creds.baseUrl) {
        return { token: creds.token, baseUrl: creds.baseUrl, userEmail: creds.userEmail };
      }
    } catch {
      // fall through — user not found or no creds
    }
    return undefined;
  }
```

- [ ] **Step 3: Update `test-runs.service.ts` — Jira call site (`postJiraComment`)**

Find lines 1599-1616:

```typescript
  async postJiraComment(itemId: number, dto: PostJiraCommentDto, actorId: number): Promise<TestRunItem> {
    const actor = await this.usersService?.loadUserWithJiraToken(actorId);
    if (!actor?.jiraToken) {
      throw new BadRequestException('JIRA Personal Access Token not configured. Set it in Settings → Integrations.');
    }

    const baseUrl = actor.jiraBaseUrl || this.jira?.systemBaseUrl;
    if (!baseUrl) {
      throw new BadRequestException('JIRA base URL not configured. Set it in Settings → Integrations.');
    }
```

Replace with:

```typescript
  async postJiraComment(itemId: number, dto: PostJiraCommentDto, actorId: number): Promise<TestRunItem> {
    const jiraCreds = await this.usersService?.resolveJiraCredentials(actorId);
    if (!jiraCreds?.token) {
      throw new BadRequestException('JIRA Personal Access Token not configured. Set it in Settings → Integrations.');
    }

    const baseUrl = jiraCreds.baseUrl || this.jira?.systemBaseUrl;
    if (!baseUrl) {
      throw new BadRequestException('JIRA base URL not configured. Set it in Settings → Integrations.');
    }
```

Then find line 1616 (the `creds` variable construction):

```typescript
    const creds = { token: actor.jiraToken, baseUrl, userEmail: actor.email };
```

Replace with:

```typescript
    const creds = { token: jiraCreds.token, baseUrl, userEmail: jiraCreds.userEmail };
```

- [ ] **Step 4: Update `test-runs.service.ts` — GitHub dispatch call site**

Find lines 871-877:

```typescript
    const actorUser = await this.usersService.loadUserWithGithubToken(actor.id);
    const githubToken = actorUser.githubToken?.trim();
    if (!githubToken) {
      throw new BadRequestException('GitHub Personal Access Token is not configured. Set it in Settings → Integrations.');
    }
```

Replace with:

```typescript
    const githubToken = await this.usersService.resolveGithubToken(actor.id);
    if (!githubToken) {
      throw new BadRequestException('GitHub Personal Access Token is not configured. Set it in Settings → Integrations.');
    }
```

- [ ] **Step 5: Update `test-runs.service.ts` — GitHub check-run callback path**

Find lines 1448-1462:

```typescript
    if (!run.githubActorUserId) {
      return;
    }
    let actorUser: import('../users/user.entity').User | null = null;
    try {
      actorUser = await this.usersService.loadUserWithGithubToken(run.githubActorUserId);
    } catch {
      return;
    }
    const githubToken = actorUser?.githubToken?.trim();
    if (!githubToken) {
      return;
    }
```

Replace with:

```typescript
    if (!run.githubActorUserId) {
      return;
    }
    let githubToken: string | null = null;
    try {
      githubToken = await this.usersService.resolveGithubToken(run.githubActorUserId);
    } catch {
      return;
    }
    if (!githubToken) {
      return;
    }
```

- [ ] **Step 6: Update `cucumber-import.service.ts`**

Find the `getCredentials` private method (lines 152-166):

```typescript
  private async getCredentials(userId: number): Promise<CucumberCredentials | null> {
    const user = await this.usersService.loadUserWithCucumberCredentials(userId);
    const userCreds = toCompleteCredentials({
      accessToken: user.cucumberAccessToken,
      clientId: user.cucumberClientId,
      uid: user.cucumberUid,
    });
    if (userCreds) return userCreds;

    return toCompleteCredentials({
      accessToken: this.fallbackAccessToken,
      clientId: this.fallbackClientId,
      uid: this.fallbackUid,
    });
  }
```

Replace with:

```typescript
  private async getCredentials(userId: number): Promise<CucumberCredentials | null> {
    const userCreds = await this.usersService.resolveCucumberCredentials(userId);
    if (userCreds) {
      const complete = toCompleteCredentials({
        accessToken: userCreds.accessToken,
        clientId: userCreds.clientId,
        uid: userCreds.uid,
      });
      if (complete) return complete;
    }

    return toCompleteCredentials({
      accessToken: this.fallbackAccessToken,
      clientId: this.fallbackClientId,
      uid: this.fallbackUid,
    });
  }
```

- [ ] **Step 7: Update `product-knowledge.controller.ts` — first call site (line 69)**

Find lines 69-72:

```typescript
    const user = await this.usersService.loadUserWithConfluenceToken(req.user.id);
    const userCreds = user.confluenceToken && user.confluenceBaseUrl
      ? { confluenceToken: user.confluenceToken, confluenceBaseUrl: user.confluenceBaseUrl, confluenceEmail: user.confluenceEmail ?? null }
      : undefined;
```

Replace with:

```typescript
    const confluenceCreds = await this.usersService.resolveConfluenceCredentials(req.user.id);
    const userCreds = confluenceCreds
      ? { confluenceToken: confluenceCreds.token, confluenceBaseUrl: confluenceCreds.baseUrl, confluenceEmail: confluenceCreds.email }
      : undefined;
```

- [ ] **Step 8: Update `product-knowledge.controller.ts` — second call site (line 110)**

Find lines 110-113:

```typescript
    const user = await this.usersService.loadUserWithConfluenceToken(req.user.id);
    const userCreds = user.confluenceToken && user.confluenceBaseUrl
      ? { confluenceToken: user.confluenceToken, confluenceBaseUrl: user.confluenceBaseUrl, confluenceEmail: user.confluenceEmail ?? null }
      : undefined;
```

Replace with:

```typescript
    const confluenceCreds = await this.usersService.resolveConfluenceCredentials(req.user.id);
    const userCreds = confluenceCreds
      ? { confluenceToken: confluenceCreds.token, confluenceBaseUrl: confluenceCreds.baseUrl, confluenceEmail: confluenceCreds.email }
      : undefined;
```

- [ ] **Step 9: Update `test-runs.service.spec.ts` mock**

Find line 63:

```typescript
  let usersService: { loadUserWithJiraToken: vi.Mock; resolveBambooCredentials: vi.Mock };
```

Replace with:

```typescript
  let usersService: { resolveJiraCredentials: vi.Mock; resolveBambooCredentials: vi.Mock; resolveGithubToken: vi.Mock };
```

Find line 80:

```typescript
    usersService = { loadUserWithJiraToken: vi.fn(), resolveBambooCredentials: vi.fn() };
```

Replace with:

```typescript
    usersService = { resolveJiraCredentials: vi.fn(), resolveBambooCredentials: vi.fn(), resolveGithubToken: vi.fn() };
```

Then search the file for any test that calls `usersService.loadUserWithJiraToken.mockResolvedValue(...)` and replace with `usersService.resolveJiraCredentials.mockResolvedValue(...)`. The mock return shape changes from `{ jiraToken, jiraBaseUrl, email }` to `{ token, baseUrl, userEmail } | null`.

- [ ] **Step 10: Update `cucumber-import.service.spec.ts` mock**

Find lines 64-70:

```typescript
const mockUsersService = () => ({
  loadUserWithCucumberCredentials: vi.fn().mockResolvedValue({
    cucumberAccessToken: null,
    cucumberClientId: null,
    cucumberUid: null,
  }),
});
```

Replace with:

```typescript
const mockUsersService = () => ({
  resolveCucumberCredentials: vi.fn().mockResolvedValue(null),
});
```

- [ ] **Step 11: Run typecheck to verify no broken references**

Run: `cd backend && npx tsc --noEmit`
Expected: PASS — no type errors. All `loadUserWith*` references in the 5 call-site files are gone. (The `loadUserWith*` methods still exist in `users.service.ts` — they're removed in Task 6.)

- [ ] **Step 12: Run the affected test suites**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/test-runs/test-runs.service.spec.ts backend/src/cucumber-import/cucumber-import.service.spec.ts backend/src/users/users.service.spec.ts`
Expected: PASS — all tests green with updated mocks.

- [ ] **Step 13: Commit**

```bash
git add backend/src/ai-generation/ai-generation.controller.ts backend/src/ai-chat/ai-chat.service.ts backend/src/test-runs/test-runs.service.ts backend/src/test-runs/test-runs.service.spec.ts backend/src/cucumber-import/cucumber-import.service.ts backend/src/cucumber-import/cucumber-import.service.spec.ts backend/src/product-knowledge/product-knowledge.controller.ts
git commit -m "refactor: route all integration token reads through UsersService resolvers"
```

---

## Task 4: Encrypt on write in all `update*Settings` methods

**Files:**
- Modify: `backend/src/users/users.service.ts` (5 `update*Settings` methods)
- Modify: `backend/src/users/users.service.spec.ts` (assert `v1:` prefix on saved values)

- [ ] **Step 1: Write failing tests that assert encrypt is called on write**

Add to `backend/src/users/users.service.spec.ts`, inside the existing `describe('updateJiraSettings()')` block, after the existing tests:

```typescript
    it('encrypts jiraToken via integration crypto before saving', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.updateJiraSettings(5, { jiraToken: 'my-token' });

      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('jira', 'my-token');
    });
```

Add similar tests to `describe('updateBambooSettings()')`, `describe('updateConfluenceSettings()')` (create if doesn't exist), `describe('updateCucumberSettings()`) (create if doesn't exist), and add a new `describe('updateGithubSettings()')`:

```typescript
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
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/users/users.service.spec.ts`
Expected: FAIL — `encrypt` is not called (current code stores plaintext).

- [ ] **Step 3: Add encrypt-on-write to all 5 `update*Settings` methods**

In `backend/src/users/users.service.ts`, update each method:

**`updateJiraSettings`** — find:

```typescript
    if (dto.jiraToken !== undefined) {
      user.jiraToken = dto.jiraToken?.trim() || null;
    }
```

Replace with:

```typescript
    if (dto.jiraToken !== undefined) {
      const trimmed = dto.jiraToken?.trim();
      user.jiraToken = trimmed ? this.integrationCrypto.encrypt('jira', trimmed) : null;
    }
```

**`updateBambooSettings`** — find:

```typescript
    if (dto.bambooToken !== undefined) {
      user.bambooToken = dto.bambooToken?.trim() || null;
    }
```

Replace with:

```typescript
    if (dto.bambooToken !== undefined) {
      const trimmed = dto.bambooToken?.trim();
      user.bambooToken = trimmed ? this.integrationCrypto.encrypt('bamboo', trimmed) : null;
    }
```

**`updateConfluenceSettings`** — find:

```typescript
    if (dto.confluenceToken !== undefined) {
      user.confluenceToken = dto.confluenceToken?.trim() || null;
    }
```

Replace with:

```typescript
    if (dto.confluenceToken !== undefined) {
      const trimmed = dto.confluenceToken?.trim();
      user.confluenceToken = trimmed ? this.integrationCrypto.encrypt('confluence', trimmed) : null;
    }
```

**`updateCucumberSettings`** — find:

```typescript
    if (dto.cucumberAccessToken !== undefined) {
      user.cucumberAccessToken = dto.cucumberAccessToken?.trim() || null;
    }
```

Replace with:

```typescript
    if (dto.cucumberAccessToken !== undefined) {
      const trimmed = dto.cucumberAccessToken?.trim();
      user.cucumberAccessToken = trimmed ? this.integrationCrypto.encrypt('cucumber', trimmed) : null;
    }
```

**`updateGithubSettings`** — find:

```typescript
    if (dto.githubToken !== undefined) {
      user.githubToken = dto.githubToken?.trim() || null;
    }
```

Replace with:

```typescript
    if (dto.githubToken !== undefined) {
      const trimmed = dto.githubToken?.trim();
      user.githubToken = trimmed ? this.integrationCrypto.encrypt('github', trimmed) : null;
    }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/users/users.service.spec.ts`
Expected: PASS — all encrypt-on-write tests green, existing `hasXToken` tests still pass (the mock `encrypt` returns `v1:enc(...)` which is truthy).

- [ ] **Step 5: Commit**

```bash
git add backend/src/users/users.service.ts backend/src/users/users.service.spec.ts
git commit -m "feat: encrypt integration tokens on write in all update*Settings methods"
```

---

## Task 5: Boot scan — `migratePlaintextTokens` + fail-closed

**Files:**
- Modify: `backend/src/users/users.service.ts` (`onModuleInit` + new private method)
- Modify: `backend/src/users/users.service.spec.ts` (boot scan tests)

- [ ] **Step 1: Write failing tests for boot scan**

Add a new `describe('onModuleInit()')` block to `backend/src/users/users.service.spec.ts`, after the last describe block inside `describe('UsersService', ...)`:

```typescript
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
      const countQb = {
        where: vi.fn().mockReturnThis(),
        orWhere: vi.fn().mockReturnThis(),
        getCount: vi.fn().mockResolvedValue(2),
      };
      userRepo.createQueryBuilder
        .mockReturnValueOnce(countQb)
        .mockReturnValue(selectQb);
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.onModuleInit();

      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('jira', 'plain-jira');
      expect(integrationCrypto.encrypt).toHaveBeenCalledWith('github', 'plain-gh');
      expect(integrationCrypto.encrypt).not.toHaveBeenCalledWith('jira', 'v1:enc(already)');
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
      const countQb = {
        where: vi.fn().mockReturnThis(),
        orWhere: vi.fn().mockReturnThis(),
        getCount: vi.fn().mockResolvedValue(1),
      };
      userRepo.createQueryBuilder
        .mockReturnValueOnce(countQb)
        .mockReturnValue(selectQb);
      userRepo.save.mockClear();

      await service.onModuleInit();

      expect(integrationCrypto.encrypt).not.toHaveBeenCalled();
      expect(userRepo.save).not.toHaveBeenCalled();
    });
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/users/users.service.spec.ts`
Expected: FAIL — `onModuleInit` is a no-op, doesn't throw, doesn't migrate.

- [ ] **Step 3: Implement the boot scan**

In `backend/src/users/users.service.ts`, add necessary imports at the top. `ServiceUnavailableException` is already imported. Add `IntegrationId` if not already imported (it was imported in Task 2).

Replace the existing `onModuleInit` (lines 36-40):

```typescript
  async onModuleInit() {
    // No-op: migration of old role strings to new roles is handled via
    // the new many-to-many. Existing members without roles will have roles = [].
    // Admins should reassign via the members page.
  }
```

With:

```typescript
  async onModuleInit() {
    await this.migratePlaintextTokens();
  }

  private static readonly TOKEN_COLUMNS: Array<{ field: keyof User; integration: IntegrationId }> = [
    { field: 'jiraToken', integration: 'jira' },
    { field: 'confluenceToken', integration: 'confluence' },
    { field: 'bambooToken', integration: 'bamboo' },
    { field: 'cucumberAccessToken', integration: 'cucumber' },
    { field: 'githubToken', integration: 'github' },
  ];

  private async migratePlaintextTokens(): Promise<void> {
    if (!this.integrationCrypto.isReady()) {
      const tokenCount = await this.userRepo
        .createQueryBuilder('u')
        .where('u.jiraToken IS NOT NULL')
        .orWhere('u.confluenceToken IS NOT NULL')
        .orWhere('u.bambooToken IS NOT NULL')
        .orWhere('u.cucumberAccessToken IS NOT NULL')
        .orWhere('u.githubToken IS NOT NULL')
        .getCount();
      if (tokenCount > 0) {
        throw new ServiceUnavailableException(
          'INTEGRATION_TOKENS_MASTER_KEY is required because integration tokens are present in the database',
        );
      }
      return;
    }

    const users = await this.userRepo
      .createQueryBuilder('u')
      .addSelect([
        'u.jiraToken',
        'u.confluenceToken',
        'u.bambooToken',
        'u.cucumberAccessToken',
        'u.githubToken',
      ])
      .getMany();

    let migratedColumns = 0;
    let migratedUsers = 0;
    for (const user of users) {
      let dirty = false;
      for (const { field, integration } of UsersService.TOKEN_COLUMNS) {
        const value = user[field] as string | null;
        if (value && !this.integrationCrypto.isEncrypted(value)) {
          try {
            (user as any)[field] = this.integrationCrypto.encrypt(integration, value);
            dirty = true;
            migratedColumns++;
          } catch (err) {
            this.logger.error(
              `Failed to encrypt ${integration} token for user #${user.id}: ${err}`,
            );
          }
        }
      }
      if (dirty) {
        await this.userRepo.save(user);
        migratedUsers++;
      }
    }

    if (migratedColumns > 0) {
      this.logger.log(
        `Migrated ${migratedColumns} plaintext token column(s) to ciphertext across ${migratedUsers} user(s)`,
      );
    }
  }
```

Note: `UsersService` does not currently have a `Logger` property or `ServiceUnavailableException` imported. Add them. Find the imports:

```typescript
import {
  Injectable,
  NotFoundException,
  ConflictException,
  OnModuleInit,
  Inject,
  BadRequestException,
} from '@nestjs/common';
```

Replace with:

```typescript
import {
  Injectable,
  NotFoundException,
  ConflictException,
  OnModuleInit,
  Inject,
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
```

Then add the logger property. Find:

```typescript
export class UsersService implements OnModuleInit {
  constructor(
```

Replace with:

```typescript
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest --config backend/vitest.config.mts run backend/src/users/users.service.spec.ts`
Expected: PASS — all boot scan tests green.

- [ ] **Step 5: Commit**

```bash
git add backend/src/users/users.service.ts backend/src/users/users.service.spec.ts
git commit -m "feat: boot-time plaintext token migration with fail-closed key-absence policy"
```

---

## Task 6: Cleanup — remove unused loaders, entity docs, env examples

**Files:**
- Modify: `backend/src/users/users.service.ts` (remove `loadUserWithJiraToken`, `loadUserWithConfluenceToken`, `loadUserWithCucumberCredentials`, `loadUserWithGithubToken`)
- Modify: `backend/src/users/user.entity.ts` (doc comments)
- Modify: `.env.example`
- Modify: `backend/.env.example`

- [ ] **Step 1: Verify no remaining references to removed loaders**

Run: `grep -rn "loadUserWithJiraToken\|loadUserWithConfluenceToken\|loadUserWithCucumberCredentials\|loadUserWithGithubToken" backend/src --include="*.ts" | grep -v ".spec.ts"`

Expected: Only the definitions in `users.service.ts` should remain. If any other file still references them, update that file to use the corresponding resolver before proceeding.

Note: `loadUserWithBambooToken` is **kept** — it's still used internally by `resolveBambooCredentials`.

- [ ] **Step 2: Remove the 4 unused loader methods from `users.service.ts`**

Find and delete these 4 methods (they are consecutive, lines 229-279):

```typescript
  async loadUserWithCucumberCredentials(userId: number): Promise<User> {
    ...
  }

  async loadUserWithJiraToken(userId: number): Promise<User> {
    ...
  }

  async loadUserWithConfluenceToken(userId: number): Promise<User> {
    ...
  }

  async loadUserWithGithubToken(userId: number): Promise<User> {
    ...
  }
```

Keep `loadUserWithBambooToken` (line 261-269).

- [ ] **Step 3: Add doc comments to `user.entity.ts` token columns**

In `backend/src/users/user.entity.ts`, update each token column with a doc comment. Find:

```typescript
  @Column({ type: 'text', nullable: true, select: false })
  jiraToken: string | null;
```

Replace with:

```typescript
  /** AES-256-GCM ciphertext (v1:-prefixed) encrypted by IntegrationCredentialsCryptoService. */
  @Column({ type: 'text', nullable: true, select: false })
  jiraToken: string | null;
```

Repeat for `confluenceToken`, `bambooToken`, `cucumberAccessToken`, and `githubToken`, adding the same doc comment above each.

- [ ] **Step 4: Add `INTEGRATION_TOKENS_MASTER_KEY` to `.env.example`**

Find the GitHub integration section in `.env.example`:

```
# GitHub integration — ingest callback auth token (required for CI → testsaurus results ingest)
GITHUB_INGEST_BEARER_TOKEN=
```

Add after it:

```

# Integration tokens encryption — master key for AES-256-GCM per-integration subkeys (HKDF)
# Set to 32 raw bytes encoded as base64, or any string (scrypt-stretched).
# Required if any user has integration tokens (Jira/Confluence/Bamboo/Cucumber/GitHub).
INTEGRATION_TOKENS_MASTER_KEY=
```

- [ ] **Step 5: Add `INTEGRATION_TOKENS_MASTER_KEY` to `backend/.env.example`**

Find the GitHub integration section in `backend/.env.example`:

```
# GitHub integration — ingest callback auth token (required for CI → testsaurus results ingest)
GITHUB_INGEST_BEARER_TOKEN=
```

Add after it:

```

# Integration tokens encryption — master key for AES-256-GCM per-integration subkeys (HKDF)
# Set to 32 raw bytes encoded as base64, or any string (scrypt-stretched).
# Required if any user has integration tokens (Jira/Confluence/Bamboo/Cucumber/GitHub).
INTEGRATION_TOKENS_MASTER_KEY=
```

- [ ] **Step 6: Run typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: PASS — no references to removed methods.

- [ ] **Step 7: Run full backend test suite**

Run: `npx vitest --config backend/vitest.config.mts run`
Expected: PASS — all tests green.

- [ ] **Step 8: Commit**

```bash
git add backend/src/users/users.service.ts backend/src/users/user.entity.ts .env.example backend/.env.example
git commit -m "refactor: remove unused token loaders, document ciphertext columns, add INTEGRATION_TOKENS_MASTER_KEY to env examples"
```

---

## Task 7: Final verification

- [ ] **Step 1: Run full typecheck across all workspaces**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 2: Run full backend test suite**

Run: `npm run test:backend`
Expected: PASS — all tests green.

- [ ] **Step 3: Run full frontend test suite (if any integration tests touch token shapes)**

Run: `npm run test:frontend`
Expected: PASS — no frontend changes were made; tests should be unaffected.

- [ ] **Step 4: Verify the spec's call-site table is fully covered**

Run: `grep -rn "loadUserWithJiraToken\|loadUserWithConfluenceToken\|loadUserWithCucumberCredentials\|loadUserWithGithubToken" backend/src --include="*.ts"`

Expected: Zero matches — all 4 loaders removed, no references remain.

Run: `grep -rn "\.jiraToken\|\.confluenceToken\|\.bambooToken\|\.cucumberAccessToken\|\.githubToken" backend/src --include="*.ts" | grep -v "user.entity.ts" | grep -v "users.service.ts" | grep -v ".spec.ts" | grep -v "database/migrations"`

Expected: Zero matches outside `users.service.ts`, `user.entity.ts`, migrations, and spec files — no consumer reads raw token fields directly.

- [ ] **Step 5: Final commit (if any remaining changes)**

If all checks pass, no additional commit needed. The implementation is complete.
