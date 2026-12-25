export interface JwtPayload {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
  [key: string]: unknown;
}

/**
 * Access-token claims added by the Auth0 post-login Action (docs/auth-and-rbac.md).
 * Namespaced because Auth0 silently drops a claim it will not accept.
 */
export const EMAIL_CLAIM = 'https://testsaurus/email';
export const EMAIL_VERIFIED_CLAIM = 'https://testsaurus/email_verified';

/** The only source of a user's email: signed by Auth0 and verified by the identity provider. */
export function verifiedEmail(payload: JwtPayload): string | undefined {
  const email = payload[EMAIL_CLAIM];
  if (payload[EMAIL_VERIFIED_CLAIM] !== true || typeof email !== 'string') return undefined;
  return email.trim() || undefined;
}

