import { createPublicKey } from 'node:crypto';

interface JwkKey {
  kid?: string;
  kty?: string;
  use?: string;
  alg?: string;
  n?: string;
  e?: string;
  [key: string]: unknown;
}

interface JwksResponse {
  keys?: JwkKey[];
}

type SecretProviderDone = (err: Error | null, secret?: string | Buffer) => void;

function parseJwtHeader(rawJwtToken: string): Record<string, unknown> {
  const [encodedHeader] = rawJwtToken.split('.');
  if (!encodedHeader) {
    throw new Error('JWT is missing a header segment');
  }

  try {
    const decodedHeader = Buffer.from(encodedHeader, 'base64url').toString('utf8');
    return JSON.parse(decodedHeader) as Record<string, unknown>;
  } catch {
    throw new Error('JWT header is not valid base64url JSON');
  }
}

function jwkToPem(jwk: JwkKey): string {
  const publicKey = createPublicKey({
    key: jwk as any,
    format: 'jwk',
  });

  return publicKey.export({
    type: 'spki',
    format: 'pem',
  }).toString();
}

export class Auth0JwksKeyProvider {
  private readonly jwksUri: string;
  private readonly cacheTtlMs: number;
  private cacheExpiresAt = 0;
  private cachedKeys = new Map<string, string>();

  constructor(auth0Domain: string, cacheTtlMs = 5 * 60 * 1000) {
    this.jwksUri = `https://${auth0Domain}/.well-known/jwks.json`;
    this.cacheTtlMs = cacheTtlMs;
  }

  async getPublicKey(kid: string): Promise<string> {
    if (Date.now() < this.cacheExpiresAt && this.cachedKeys.has(kid)) {
      return this.cachedKeys.get(kid)!;
    }

    const response = await fetch(this.jwksUri);
    if (!response.ok) {
      throw new Error(`Failed to fetch JWKS: ${response.status}`);
    }

    const jwks = await response.json() as JwksResponse;
    const keys = Array.isArray(jwks.keys) ? jwks.keys : [];
    const nextCache = new Map<string, string>();

    for (const key of keys) {
      if (!key.kid || key.kty !== 'RSA' || (key.use && key.use !== 'sig')) {
        continue;
      }
      nextCache.set(key.kid, jwkToPem(key));
    }

    this.cachedKeys = nextCache;
    this.cacheExpiresAt = Date.now() + this.cacheTtlMs;

    const publicKey = this.cachedKeys.get(kid);
    if (!publicKey) {
      throw new Error(`Unable to find JWKS key for kid "${kid}"`);
    }

    return publicKey;
  }

  secretOrKeyProvider() {
    return (_request: unknown, rawJwtToken: string, done: SecretProviderDone) => {
      let header: Record<string, unknown>;
      try {
        header = parseJwtHeader(rawJwtToken);
      } catch (error) {
        done(error as Error);
        return;
      }

      const kid = typeof header.kid === 'string' ? header.kid : null;
      if (!kid) {
        done(new Error('JWT header is missing kid'));
        return;
      }

      this.getPublicKey(kid)
        .then((publicKey) => done(null, publicKey))
        .catch((error) => done(error as Error));
    };
  }
}

export function createAuth0SecretOrKeyProvider(auth0Domain: string, cacheTtlMs?: number) {
  return new Auth0JwksKeyProvider(auth0Domain, cacheTtlMs).secretOrKeyProvider();
}

export const __testables__ = {
  parseJwtHeader,
  jwkToPem,
};
