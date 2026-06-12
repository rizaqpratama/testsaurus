import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { createAuth0SecretOrKeyProvider } from './jwks-key-provider';

export interface JwtPayload {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
  [key: string]: unknown;
}

export function buildJwtStrategyOptions(configService: ConfigService) {
  const auth0Domain = configService.get<string>('AUTH0_DOMAIN');
  const auth0Audience = configService.get<string>('AUTH0_AUDIENCE');

  return {
    secretOrKeyProvider: createAuth0SecretOrKeyProvider(auth0Domain),
    jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
    audience: auth0Audience,
    issuer: `https://${auth0Domain}/`,
    algorithms: ['RS256'] as const,
  };
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super(buildJwtStrategyOptions(configService));
  }

  validate(payload: JwtPayload): JwtPayload {
    return payload;
  }
}
