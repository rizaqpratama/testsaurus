# implementation_plan.md

RequestFeedback = true

## Goal
Change Cucumber import credential resolution to avoid mixed credential tuples:
- Use complete user credentials when all 3 user fields are present.
- Otherwise use complete env fallback credentials when all 3 env fields are present.
- Otherwise fail as not configured.

## Scope
Backend-only change in Cucumber import auth credential selection.

## Planned changes
1. Introduce complete-credential checks
- File: `backend/src/cucumber-import/cucumber-import.service.ts`
- Add a small helper to validate that a credential set has all required values (`accessToken`, `clientId`, `uid`).

2. Make user credential resolution all-or-nothing
- Update `getCredentials(userId)`:
  - Load user creds.
  - If user has all three fields, return user creds.
  - Else if env has all three fields, return env creds.
  - Else return null/empty result indicating unavailable credentials.

3. Unify enablement + header generation on resolved source
- Update `isEnabled(userId?)` to use the same complete-set logic (no per-field merge).
- Update `authHeaders(userId?)` to build headers only from the resolved complete credential tuple.

4. Keep error semantics stable
- Keep existing `ServiceUnavailableException('Cucumber Studio credentials not configured')` path in `cucumberFetch` when no complete tuple is available.

## Validation
- Type-check backend workspace to ensure no signature/type regressions.
- Manual behavior check:
  - With complete user creds + complete env creds: uses user creds.
  - With partial user creds + complete env creds: uses env creds (not mixed).
  - With partial user creds + partial/absent env creds: returns not configured error.
