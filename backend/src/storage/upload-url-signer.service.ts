import { createHmac, hkdfSync, scryptSync, timingSafeEqual } from 'crypto';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const INFO = 'testsaurus-uploads-signing';
const SALT = 'testsaurus-uploads-signing-salt';
const DEFAULT_TTL_MS = 3_600_000;

/**
 * Signs `/uploads/*key` download links so the route can stay `@SkipAuth()`
 * (browsers won't attach the app's in-memory bearer token to a plain
 * <img src>/<a href>) while still requiring the backend to have already
 * authorized the caller for that specific key before handing out a link.
 */
@Injectable()
export class UploadUrlSignerService {
  private readonly logger = new Logger(UploadUrlSignerService.name);
  private readonly key: Buffer | null;

  constructor(config: ConfigService) {
    const raw = config.get<string>('INTEGRATION_TOKENS_MASTER_KEY');
    if (!raw?.trim()) {
      this.key = null;
      this.logger.warn(
        'INTEGRATION_TOKENS_MASTER_KEY not set — upload URL signing disabled, artifact downloads will fail',
      );
      return;
    }

    let master: Buffer;
    const b = Buffer.from(raw, 'base64');
    master = b.length === 32 ? b : scryptSync(raw, SALT, 32);

    this.key = Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), Buffer.from(INFO), 32));
  }

  sign(objectKey: string, ttlMs: number = DEFAULT_TTL_MS): { exp: number; sig: string } {
    if (!this.key) {
      throw new ServiceUnavailableException('Upload URL signing is not configured');
    }
    const exp = Date.now() + ttlMs;
    const sig = createHmac('sha256', this.key).update(`${objectKey}:${exp}`).digest('base64url');
    return { exp, sig };
  }

  verify(objectKey: string, exp: number, sig: string): boolean {
    if (!this.key || !sig || !Number.isFinite(exp) || exp < Date.now()) return false;

    const expected = createHmac('sha256', this.key).update(`${objectKey}:${exp}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  buildUrl(objectKey: string, ttlMs: number = DEFAULT_TTL_MS): string {
    const { exp, sig } = this.sign(objectKey, ttlMs);
    return `/uploads/${objectKey}?exp=${exp}&sig=${encodeURIComponent(sig)}`;
  }
}
