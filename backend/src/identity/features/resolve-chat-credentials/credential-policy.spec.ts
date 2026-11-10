import { modelCredentialsFixture } from '../../../../test/fixtures/model-credentials.fixture';
import { CredentialsCryptoService } from '../../../platform/public/credentials-crypto.service';
import { ModelCredentialAccess } from '../../public/model-credentials.types';

const card = (overrides: Partial<ModelCredentialAccess> = {}): ModelCredentialAccess => ({
  kind: 'personal', ownerUserId: 42, provider: 'openai', enabled: true, encryptedSecret: 'sealed', ...overrides,
});
function fixture() {
  const crypto = { assertReady: vi.fn(), encryptJson: vi.fn(), decryptJson: vi.fn().mockReturnValue({ apiKey: 'stored-key' }) };
  const config = { get: vi.fn().mockReturnValue(' env-key ') };
  return { credentials: modelCredentialsFixture(config, crypto), crypto, config };
}

describe('Identity model credential policies', () => {
  it('denies another owner before decryption for chat and discovery', () => {
    const { credentials, crypto } = fixture();
    expect(() => credentials.forChat(card(), 99)).toThrow('Not your model card');
    expect(() => credentials.forDiscovery('openai', { userId: 99, modelCardId: 1 }, card())).toThrow('Not your model card');
    expect(crypto.decryptJson).not.toHaveBeenCalled();
  });

  it('preserves the distinction between disabled chat use and credential discovery for configuration', () => {
    const { credentials } = fixture();
    expect(() => credentials.forChat(card({ enabled: false }), 42)).toThrow('disabled');
    expect(credentials.forDiscovery('openai', { userId: 42, modelCardId: 1 }, card({ enabled: false }))).toBe('stored-key');
  });

  it('does not decrypt a stored credential for a different provider', () => {
    const { credentials, crypto } = fixture();
    expect(() => credentials.forDiscovery('anthropic', { userId: 42, modelCardId: 7 }, card())).toThrow('not a anthropic card');
    expect(crypto.decryptJson).not.toHaveBeenCalled();
  });

  it('uses the typed key first and preserves stored-key then environment-key fallback', () => {
    const { credentials, crypto, config } = fixture();
    expect(credentials.forDiscovery('openai', { userId: 42, modelCardId: 7, apiKey: ' typed ' }, null)).toBe('typed');
    expect(crypto.decryptJson).not.toHaveBeenCalled();
    expect(config.get).not.toHaveBeenCalled();
    expect(credentials.forDiscovery('openai', { userId: 42, modelCardId: 7 }, card())).toBe('stored-key');
    crypto.decryptJson.mockReturnValueOnce({ apiKey: ' ' });
    expect(credentials.forDiscovery('openai', { userId: 42, modelCardId: 7 }, card())).toBe('env-key');
    expect(() => credentials.forDiscovery('openai', { userId: 42, modelCardId: 7 }, null)).toThrow('Model card not found');
  });

  it('retains the existing AES-GCM payload format with the real Platform cipher', () => {
    const key = Buffer.alloc(32, 7).toString('base64');
    const cipher = new CredentialsCryptoService({ get: () => key } as any);
    const credentials = modelCredentialsFixture({ get: vi.fn() }, cipher);
    const sealed = credentials.seal('private-provider-key');
    expect(sealed).not.toContain('private-provider-key');
    expect(cipher.decryptJson(sealed)).toEqual({ apiKey: 'private-provider-key' });
    expect(credentials.forChat(card({ encryptedSecret: sealed }), 42)).toBe('private-provider-key');
  });
});
