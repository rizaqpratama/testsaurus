import { createPublicKey, generateKeyPairSync } from 'node:crypto';
import { Auth0JwksKeyProvider, __testables__ } from '../../identity/adapters/auth0/jwks-key-provider';

function createJwtWithHeader(header: Record<string, unknown>) {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify({ sub: 'auth0|123' })).toString('base64url');
  return `${encodedHeader}.${encodedPayload}.signature`;
}

describe('Auth0JwksKeyProvider', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns a PEM public key for a matching kid', async () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    const expectedPem = createPublicKey({ key: jwk, format: 'jwk' }).export({
      type: 'spki',
      format: 'pem',
    }).toString();

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ ...jwk, kid: 'kid-1', kty: 'RSA', use: 'sig' }],
      }),
    } as Response);

    const provider = new Auth0JwksKeyProvider('tenant.auth0.com');
    await expect(provider.getPublicKey('kid-1')).resolves.toBe(expectedPem);
    expect(global.fetch).toHaveBeenCalledWith('https://tenant.auth0.com/.well-known/jwks.json');
  });

  it('caches the JWKS response for repeated kid lookups within ttl', async () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ ...jwk, kid: 'kid-1', kty: 'RSA', use: 'sig' }],
      }),
    } as Response);

    const provider = new Auth0JwksKeyProvider('tenant.auth0.com');
    await provider.getPublicKey('kid-1');
    await provider.getPublicKey('kid-1');

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('errors when the token header is missing kid', async () => {
    const provider = new Auth0JwksKeyProvider('tenant.auth0.com');
    const callback = vi.fn();

    provider.secretOrKeyProvider()(null, createJwtWithHeader({ alg: 'RS256' }), callback);

    expect(callback).toHaveBeenCalledWith(expect.any(Error));
    expect((callback.mock.calls[0][0] as Error).message).toBe('JWT header is missing kid');
  });

  it('errors when no matching key exists in JWKS', async () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ ...jwk, kid: 'other-kid', kty: 'RSA', use: 'sig' }],
      }),
    } as Response);

    const provider = new Auth0JwksKeyProvider('tenant.auth0.com');

    await expect(provider.getPublicKey('missing-kid')).rejects.toThrow('Unable to find JWKS key for kid "missing-kid"');
  });
});

describe('jwks key provider internals', () => {
  it('parses a JWT header from base64url JSON', () => {
    const token = createJwtWithHeader({ kid: 'kid-1', alg: 'RS256' });
    expect(__testables__.parseJwtHeader(token)).toEqual({ kid: 'kid-1', alg: 'RS256' });
  });

  it('converts RSA JWKs to PEM', () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    const pem = __testables__.jwkToPem({ ...jwk, kid: 'kid-1', kty: 'RSA', use: 'sig' });
    expect(pem).toContain('BEGIN PUBLIC KEY');
  });
});
