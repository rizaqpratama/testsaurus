import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  scryptSync,
} from 'crypto';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type IntegrationId = 'jira' | 'confluence' | 'cucumber' | 'github' | 'github_repair' | 'google_chat';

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
    return Buffer.from(hkdfSync('sha256', this.masterKey!, Buffer.alloc(0), info, 32));
  }
}
