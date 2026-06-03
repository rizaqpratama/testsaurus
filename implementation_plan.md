# Task
Fix backend dev startup failure caused by `jwks-rsa` requiring ESM-only `jose` from the CommonJS Nest runtime.

## Current State
- Backend watch compile succeeds, then runtime crashes during auth bootstrap with:
  - `Error [ERR_REQUIRE_ESM]: require() of ES Module .../node_modules/jose/dist/webapi/index.js from .../node_modules/jwks-rsa/src/utils.js not supported`
- The current JWT strategy at `backend/src/common/guards/jwt.strategy.ts` uses `passportJwtSecret(...)` from `jwks-rsa`.
- `backend` compiles to CommonJS (`backend/tsconfig.json` has `"module": "commonjs"`).
- Installed dependency graph shows:
  - `jwks-rsa@4.0.1`
  - `jose@6.2.2` with `"type": "module"`
- This makes the backend fail at runtime before any app logic executes.

## Objective
- Restore backend startup in dev without changing the external Auth0 JWT validation behavior.
- Remove the `jwks-rsa` runtime incompatibility from the auth path.
- Keep the Nest/Passport guard structure intact so the rest of the auth flow continues working as before.

## Execution Plan
1. Replace `jwks-rsa` usage in `JwtStrategy`
   - remove `passportJwtSecret(...)` from the runtime path
   - provide `passport-jwt` with a local `secretOrKeyProvider` implementation instead

2. Implement an internal JWKS-backed public-key resolver
   - fetch the Auth0 JWKS from the existing `AUTH0_DOMAIN` URL
   - resolve the JWT `kid` from the token header
   - convert the matching RSA JWK to a PEM/SPKI public key using Node `crypto`
   - add lightweight in-memory caching so startup/runtime behavior stays efficient

3. Add focused regression coverage
   - verify the provider resolves a key for a matching `kid`
   - verify it errors cleanly for malformed tokens or missing keys
   - verify `JwtStrategy` still wires audience, issuer, and `RS256` settings correctly

4. Verify backend startup path
   - run targeted backend tests for the new provider/strategy
   - run backend build/typecheck as needed
   - run the backend dev/start command enough to confirm the ESM crash is gone

## Scope
- `backend/src/common/guards/jwt.strategy.ts`
- new helper/provider file(s) under `backend/src/common/guards/`
- related backend auth tests

## Validation
- targeted backend tests for JWT/JWKS strategy behavior
- backend build or typecheck
- backend start/dev smoke verification that the `ERR_REQUIRE_ESM` crash no longer occurs

## Notes / Assumptions
- A dependency pin/override could also solve this, but it is less reliable in the current workspace because it depends on package-manager reinstall state and future lockfile behavior.
- A local JWKS resolver is the more stable fix under the current CommonJS Nest setup.

## RequestFeedback
true
