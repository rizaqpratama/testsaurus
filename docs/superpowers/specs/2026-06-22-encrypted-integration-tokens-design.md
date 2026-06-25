# Encrypted user integration tokens

**Status:** Approved
**Date:** 2026-06-22
**Branch context:** `feature/allure-report-parser` (GitHub PAT migration adds a 5th plaintext token; this spec closes the plaintext-at-rest gap for all of them)

## Problem

`User` entity stores five third-party integration tokens as plaintext `text` columns:

| Column | Added | Consumers |
|---|---|---|
| `jiraToken` | initial schema | `ai-generation.controller`, `ai-chat.service`, `test-runs.service` (Jira comment post), `users.service.getMe` |
| `confluenceToken` | initial schema | `product-knowledge.controller` (×2), `users.service.getMe` |
| `bambooToken` | `1760000000000` | `users.service.resolveBambooCredentials`, `users.service.getMe` |
| `cucumberAccessToken` | `1747000000001` | `cucumber-import.service`, `users.service.getMe` |
| `githubToken` | uncommitted `1760600000000` | `test-runs.service` (workflow dispatch + check-run), `users.service.getMe` |

All five use `select: false` so they don't leak through default TypeORM selects, but `select: false` is **not** encryption — anyone with DB read access or a SQL dump sees cleartext. The only AES-256-GCM encryption in the codebase today is `CredentialsCryptoService` for LLM BYOK (`LlmModelCard.encryptedSecret`), gated by `LLM_CREDENTIALS_ENCRYPTION_KEY`.

## Goal

Encrypt all five user integration tokens at rest with AES-256-GCM, with one master key and cryptographic per-integration isolation, without changing the frontend or any API contract. Existing plaintext rows must be migrated transparently on boot.

## Non-goals

- Key rotation tooling (manual: set a new master key and run a re-encrypt migration — future work).
- Per-integration separate env vars (rejected: HKDF gives per-integration subkeys from one secret).
- Frontend changes (none needed — `hasXToken` flags and forms are unchanged).
- LLM BYOK crypto (untouched — separate service, separate key).
- Schema migrations (none — ciphertext fits in existing `text` columns).

## Decisions (locked)

| Decision | Choice | Rejected alternatives |
|---|---|---|
| Scope | All 5 user integration tokens | GitHub-only; GitHub + one other |
| Key strategy | 1 master env var + HKDF per integration | 1 env var per integration; single shared key |
| Migration | Synchronous background re-encryption on boot | Lazy migration on read/write; wipe and re-enter |
| Service location | New `IntegrationCredentialsCryptoService` under `backend/src/common/crypto/` | Extend LLM crypto service; unify all crypto |
| Read path | Centralized resolvers in `UsersService` | Hydrate-on-load helper; `UserCredentials` value object |
| Boot scan | Synchronous, blocking | Async, non-blocking |
| Key absence | Hard fail (fail closed) | Soft warn + read-only; soft warn + disable integrations |

## Architecture

### New service: `IntegrationCredentialsCryptoService`

Location: `backend/src/common/crypto/integration-credentials-crypto.service.ts`

Single master key from `INTEGRATION_TOKENS_MASTER_KEY` (32 raw bytes base64-decoded, or scrypt-stretched if not 32 bytes — same convention as `LLM_CREDENTIALS_ENCRYPTION_KEY`). Per-integration subkey derived via HKDF-SHA256:

```
masterKey = INTEGRATION_TOKENS_MASTER_KEY
subkey(integration) = HKDF-SHA256(masterKey, salt=null, info="testsaurus-integration-"+integration)
ciphertext = "v1:" + base64( iv(12) || tag(16) || AES-256-GCM-encrypt(subkey, plaintext) )
```

Public API:
- `encrypt(integration: IntegrationId, plaintext: string): string`
- `decrypt(integration: IntegrationId, ciphertext: string): string` — throws on `v1:` payload that fails auth-tag verification; returns input **unchanged** if no `v1:` prefix (legacy plaintext — only safe during the migration scan; after boot scan completes, all rows are `v1:`)
- `isEncrypted(value: string): boolean` — checks `v1:` prefix
- `assertReady(): void` — throws if master key not set

`IntegrationId` type: `'jira' | 'confluence' | 'bamboo' | 'cucumber' | 'github'`.

Subkey isolation guarantee: a ciphertext encrypted under the `jira` subkey cannot be decrypted with the `github` subkey (the GCM auth tag will fail). This is the cryptographic per-integration boundary the user asked for, derived from a single env var.

### Boot behavior — `UsersService.OnModuleInit`

The existing `UsersService` already implements `OnModuleInit`. The boot scan runs synchronously inside it, before the module is considered ready.

1. **Key absent + token rows exist → throw, refuse to boot.**
   Check the master key via `integrationCrypto.assertReady()`; if it throws, query `SELECT 1 FROM users WHERE "jiraToken" IS NOT NULL OR "confluenceToken" IS NOT NULL OR "bambooToken" IS NOT NULL OR "cucumberAccessToken" IS NOT NULL OR "githubToken" IS NOT NULL LIMIT 1`. If any row exists → throw `ServiceUnavailableException('INTEGRATION_TOKENS_MASTER_KEY is required because integration tokens are present in the database')`. If zero rows → log a warning and boot (fresh-install grace).

2. **Key present → run `migratePlaintextTokens()` synchronously.**
   - Load all users with `.addSelect` for all 5 token columns.
   - For each user, for each token: if value is non-null and `!isEncrypted(value)` → `encrypt(integration, value)`, mark user dirty.
   - Save dirty users in a batch (`userRepo.save(dirtyUsers)`).
   - Log: `"Migrated N plaintext token column(s) to ciphertext across M user(s)"`.
   - If a single row fails to encrypt → log the error and continue (do not wedge boot on one bad row).

### Entity changes — `user.entity.ts`

The 5 token columns stay `text, nullable: true, select: false`. Ciphertext is text — no schema migration needed. Add a doc comment on each column noting it stores `v1:`-prefixed AES-256-GCM ciphertext (encrypted by `IntegrationCredentialsCryptoService`).

No new migrations. No new columns.

### Read path — `UsersService` resolvers

All consumers stop touching `user.XToken` directly. The existing resolver pattern is extended to all 5 integrations:

| Resolver | Returns | Replaces |
|---|---|---|
| `resolveJiraCredentials(userId)` | `{ token, baseUrl, userEmail }` | already exists — add decrypt |
| `resolveBambooCredentials(userId)` | `{ baseUrl, token }` | already exists — add decrypt |
| `resolveConfluenceCredentials(userId)` | `{ token, baseUrl, email }` | **new** — replaces inline reads in `product-knowledge.controller` |
| `resolveCucumberCredentials(userId)` | `{ accessToken, clientId, uid }` | **new** — replaces inline read in `cucumber-import.service` |
| `resolveGithubToken(userId)` | `string \| null` | **new** — replaces `loadUserWithGithubToken` in `test-runs.service` |

Each resolver:
1. Load user via `.addSelect` for the relevant token column(s) only (not all 5 — minimize exposure).
2. If token is null → return null/empty as appropriate to the existing contract.
3. If token is `v1:`-prefixed → `decrypt(integration, value)`. (After boot scan, all rows are `v1:`. The legacy-plaintext passthrough in `decrypt` exists only for the scan itself; resolvers do not rely on it.)
4. Return a typed object (never the raw `User` entity).

Plaintext never leaves `UsersService`. Callers receive decrypted values in purpose-built shapes.

### Call-site updates

Five files read user tokens today (some with multiple call sites). Each switches to a resolver:

| File:line | Current | After |
|---|---|---|
| `ai-generation.controller.ts:61` | `user.jiraToken && user.jiraBaseUrl` → `{ token: user.jiraToken, baseUrl, userEmail }` | `usersService.resolveJiraCredentials(userId)` |
| `ai-chat.service.ts:1157` | same inline pattern | `usersService.resolveJiraCredentials(userId)` |
| `cucumber-import.service.ts:155` | `user.cucumberAccessToken` passed to client | `usersService.resolveCucumberCredentials(userId)` |
| `product-knowledge.controller.ts:70` | inline `{ confluenceToken, confluenceBaseUrl, confluenceEmail }` object | `usersService.resolveConfluenceCredentials(userId)` |
| `product-knowledge.controller.ts:111` | same inline pattern | `usersService.resolveConfluenceCredentials(userId)` |
| `test-runs.service.ts:1601` | `actor.jiraToken` for Jira comment post | `usersService.resolveJiraCredentials(actor.id)` |
| `test-runs.service.ts:868` | `usersService.loadUserWithGithubToken(actor.id)` → `actorUser.githubToken` | `usersService.resolveGithubToken(actor.id)` |
| `test-runs.service.ts` (check-run callback path) | `usersService.loadUserWithGithubToken(run.githubActorUserId)` → `actorUser.githubToken` | `usersService.resolveGithubToken(run.githubActorUserId)` |

`loadUserWithGithubToken` is removed once both call sites move to `resolveGithubToken`.

### Write path — `users.service.ts`

Every `update*Settings` method encrypts on write:

- `updateJiraSettings`: `user.jiraToken = dto.jiraToken !== undefined ? (dto.jiraToken?.trim() ? encrypt('jira', dto.jiraToken.trim()) : null) : user.jiraToken`
- `updateConfluenceSettings`: same pattern with `'confluence'`
- `updateBambooSettings`: same with `'bamboo'`
- `updateCucumberSettings`: `cucumberAccessToken` encrypted with `'cucumber'`; `cucumberClientId` and `cucumberUid` are non-secret identifiers, left as-is
- `updateGithubSettings` (new, uncommitted): same with `'github'`

`getMe` is unchanged in shape — it returns `hasJiraToken: !!user.jiraToken` etc., which works on ciphertext (just checks non-null). Because the token columns are `select: false`, they are absent from the default TypeORM projection; `getMe` must keep its existing `.addSelect` calls to load the non-null signal. The only change is that the loaded value is now `v1:` ciphertext; `!!user.jiraToken` still evaluates to `true` for non-null ciphertext.

### Env / config

Add to both `.env.example` and `backend/.env.example`:

```
# Integration tokens encryption — master key for AES-256-GCM per-integration subkeys (HKDF)
# Set to 32 raw bytes encoded as base64, or any string (scrypt-stretched). Required if any user has integration tokens.
INTEGRATION_TOKENS_MASTER_KEY=
```

Place it adjacent to the existing `LLM_CREDENTIALS_ENCRYPTION_KEY` block for discoverability.

### Frontend

No changes. `hasGithubToken` / `hasJiraToken` / etc. flags are unchanged. The settings forms already send plaintext over HTTPS, which the backend encrypts on save.

## Testing

### Unit — `integration-credentials-crypto.service.spec.ts` (new)

- Round-trip: `encrypt('jira', x)` → `decrypt('jira', _)` === `x` for all 5 integration ids.
- Subkey isolation: `decrypt('github', encrypt('jira', x))` throws (auth-tag failure).
- `v1:` prefix present on all ciphertext.
- `isEncrypted('v1:...')` === true; `isEncrypted('plaintext')` === false.
- Legacy plaintext passthrough: `decrypt('jira', 'not-encrypted')` returns `'not-encrypted'` (migration-scan contract).
- `assertReady()` throws when `INTEGRATION_TOKENS_MASTER_KEY` unset.

### Unit — `users.service.spec.ts` (extend existing)

- `resolveJiraCredentials(userId)` returns decrypted `{ token, baseUrl, userEmail }` when the stored value is `v1:` ciphertext.
- `updateJiraSettings(userId, { jiraToken: 'pat' })` stores a `v1:`-prefixed value on the entity.
- `getMe(userId)` still returns `hasJiraToken: true` when the stored value is non-null ciphertext.
- Boot scan `migratePlaintextTokens()`: given a mock user with plaintext `jiraToken='pat'`, after scan the entity's `jiraToken` is `v1:`-prefixed.
- Boot scan is idempotent: a second run migrates zero rows.
- Key absent + token row exists → `OnModuleInit` throws.
- Key absent + zero token rows → `OnModuleInit` logs and returns.

### Integration — `users.boot.e2e.spec.ts` (new, optional)

- Boot with key set + a seeded plaintext user → after boot, DB row has `v1:` ciphertext.
- Boot without key + existing token row → boot throws.

## Failure modes

| Scenario | Behavior |
|---|---|
| Master key missing, no token rows | Boot succeeds with warning |
| Master key missing, ≥1 token row | Boot throws (fail closed) |
| Master key present, 1 row fails to encrypt | Log error, continue boot, other rows still migrate |
| Master key rotated without re-encrypt | All `decrypt` calls throw (auth-tag fail); resolvers return null/empty; integrations appear unconfigured — operator must re-encrypt with old key first (manual run, out of scope) |
| Ciphertext corrupted in DB | `decrypt` throws; resolver returns null/empty; user must re-enter token in Settings |

## Open questions

None. All decisions locked during brainstorming.

## Out of scope

- Key rotation tooling.
- Per-integration env vars.
- Frontend changes.
- LLM BYOK crypto changes.
- Schema migrations.
- Encrypting `cucumberClientId` / `cucumberUid` (non-secret identifiers).
