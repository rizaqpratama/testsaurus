import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import {
  IntegrationCredentialsCryptoService,
  IntegrationId,
} from '../../platform/public/integration-credentials-crypto.service';

const VALID_KEY = Buffer.alloc(32, 7).toString('base64');
const INTEGRATIONS: IntegrationId[] = ['jira', 'confluence', 'cucumber', 'github', 'google_chat'];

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

    it('ciphertext encrypted with confluence subkey cannot be decrypted with cucumber subkey', () => {
      const enc = service.encrypt('confluence', 'my-confluence-token');
      expect(() => service.decrypt('cucumber', enc)).toThrow();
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
