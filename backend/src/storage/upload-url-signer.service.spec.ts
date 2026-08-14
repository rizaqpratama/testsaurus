import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { UploadUrlSignerService } from './upload-url-signer.service';

const VALID_KEY = Buffer.alloc(32, 7).toString('base64');

async function makeService(key: string | undefined): Promise<UploadUrlSignerService> {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      UploadUrlSignerService,
      { provide: ConfigService, useValue: { get: vi.fn().mockReturnValue(key) } },
    ],
  }).compile();
  return module.get(UploadUrlSignerService);
}

describe('UploadUrlSignerService', () => {
  let service: UploadUrlSignerService;

  beforeEach(async () => {
    service = await makeService(VALID_KEY);
  });

  describe('sign/verify round-trip', () => {
    it('verifies a signature it just minted', () => {
      const { exp, sig } = service.sign('abc123.png');
      expect(service.verify('abc123.png', exp, sig)).toBe(true);
    });

    it('rejects a signature checked against a different key', () => {
      const { exp, sig } = service.sign('abc123.png');
      expect(service.verify('other-key.png', exp, sig)).toBe(false);
    });

    it('rejects a tampered signature', () => {
      const { exp, sig } = service.sign('abc123.png');
      const lastChar = sig[sig.length - 1];
      const tampered = sig.slice(0, -1) + (lastChar === 'A' ? 'B' : 'A');
      expect(service.verify('abc123.png', exp, tampered)).toBe(false);
    });

    it('rejects an expired signature', () => {
      const { sig } = service.sign('abc123.png');
      expect(service.verify('abc123.png', Date.now() - 1, sig)).toBe(false);
    });

    it('rejects a missing signature', () => {
      const { exp } = service.sign('abc123.png');
      expect(service.verify('abc123.png', exp, '')).toBe(false);
    });

    it('rejects a non-finite expiry', () => {
      const { sig } = service.sign('abc123.png');
      expect(service.verify('abc123.png', NaN, sig)).toBe(false);
    });
  });

  describe('buildUrl', () => {
    it('returns an /uploads/ path carrying exp and sig query params that verify', () => {
      const url = service.buildUrl('abc123.png');
      const match = url.match(/^\/uploads\/(.+)\?exp=(\d+)&sig=(.+)$/);
      expect(match).not.toBeNull();
      const [, key, exp, sig] = match!;
      expect(key).toBe('abc123.png');
      expect(service.verify(key, Number(exp), decodeURIComponent(sig))).toBe(true);
    });
  });

  describe('missing master key', () => {
    beforeEach(async () => {
      service = await makeService(undefined);
    });

    it('sign throws ServiceUnavailableException', () => {
      expect(() => service.sign('abc123.png')).toThrow(ServiceUnavailableException);
    });

    it('buildUrl throws ServiceUnavailableException', () => {
      expect(() => service.buildUrl('abc123.png')).toThrow(ServiceUnavailableException);
    });

    it('verify returns false rather than throwing', () => {
      expect(service.verify('abc123.png', Date.now() + 60_000, 'anything')).toBe(false);
    });
  });
});
