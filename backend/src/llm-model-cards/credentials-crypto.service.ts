import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * AES-256-GCM for personal LLM BYOK payloads stored on `LlmModelCard.encryptedSecret`.
 * Set `LLM_CREDENTIALS_ENCRYPTION_KEY` to 32 raw bytes encoded as base64, or any string (scrypt-stretched).
 */
@Injectable()
export class CredentialsCryptoService {
  private readonly logger = new Logger(CredentialsCryptoService.name);
  private readonly key: Buffer | null;

  constructor(private readonly config: ConfigService) {
    const raw = this.config.get<string>('LLM_CREDENTIALS_ENCRYPTION_KEY');
    if (!raw?.trim()) {
      this.key = null;
      this.logger.warn('LLM_CREDENTIALS_ENCRYPTION_KEY not set — personal model secrets cannot be stored');
      return;
    }
    try {
      const b = Buffer.from(raw, 'base64');
      if (b.length === 32) {
        this.key = b;
        return;
      }
    } catch {
      /* fall through */
    }
    this.key = scryptSync(raw, 'testsaurus-llm-cred-salt', 32);
  }

  assertReady(): void {
    if (!this.key) {
      throw new Error('LLM_CREDENTIALS_ENCRYPTION_KEY is required to save personal LLM credentials');
    }
  }

  encryptJson(obj: Record<string, unknown>): string {
    this.assertReady();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key!, iv);
    const plain = Buffer.from(JSON.stringify(obj), 'utf8');
    const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, enc]).toString('base64');
  }

  decryptJson(payload: string): Record<string, unknown> {
    this.assertReady();
    const buf = Buffer.from(payload, 'base64');
    if (buf.length < 28) throw new Error('Invalid encrypted payload');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', this.key!, iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return JSON.parse(dec.toString('utf8')) as Record<string, unknown>;
  }
}
