/**
 * Metadata key that marks a route as reachable without authentication.
 *
 * Platform owns the key so its technical endpoints (health) can opt out of
 * authentication without importing Identity. Identity's `SkipAuth()` writes the
 * same key and its `AuthGuard` reads it, so the value must not change.
 */
export const IS_PUBLIC_KEY = 'isPublic';
