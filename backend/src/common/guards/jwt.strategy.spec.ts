import { ConfigService } from '@nestjs/config';
import { ExtractJwt } from 'passport-jwt';
import { buildJwtStrategyOptions, JwtStrategy } from '../../identity/adapters/auth0/jwt.strategy';

describe('JwtStrategy', () => {
  const configService = {
    get: vi.fn((key: string) => {
      if (key === 'AUTH0_DOMAIN') return 'tenant.auth0.com';
      if (key === 'AUTH0_AUDIENCE') return 'https://testsaurus-api';
      return undefined;
    }),
  } as unknown as ConfigService;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds the expected passport-jwt options', () => {
    const options = buildJwtStrategyOptions(configService);
    const req = {
      headers: {
        authorization: 'Bearer token-123',
      },
    };

    expect(typeof options.secretOrKeyProvider).toBe('function');
    expect(options.jwtFromRequest(req as any)).toBe(ExtractJwt.fromAuthHeaderAsBearerToken()(req as any));
    expect(options.audience).toBe('https://testsaurus-api');
    expect(options.issuer).toBe('https://tenant.auth0.com/');
    expect(options.algorithms).toEqual(['RS256']);
  });

  it('returns the payload unchanged from validate()', () => {
    const strategy = new JwtStrategy(configService);
    const payload = { sub: 'auth0|123', email: 'user@test.dev' };

    expect(strategy.validate(payload)).toBe(payload);
  });
});
