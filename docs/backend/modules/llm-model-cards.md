# LLM Model Cards Module

**Path**: `backend/src/llm-model-cards/`  
**Controllers**: `AdminLlmModelCardsController`, `UserLlmModelCardsController`, `LlmModelCardsCatalogController`  
**Services**: `LlmModelCardsService`, `LlmProviderModelsService`  
**Entities**: `LlmModelCard`, `LlmPlatformSettings`

---

## Overview

Manages LLM model configurations with two card kinds: **system** (platform-wide, env-backed credentials) and **personal** (user BYOK, AES-256-GCM encrypted secrets). Provides model resolution for chat and generation, plus a catalog picker for users.

Two invariants worth knowing before changing anything here:

- **There is no per-card base URL.** Each provider is pinned to its own official endpoint. The field used to exist, and it let anyone with card-write access redirect a card at an arbitrary host that the server would then send the card's decrypted API key to. `glm` and `ollama` were removed alongside it — GLM's OpenAI-compatible mode *required* a base URL and Ollama was nothing but one.
- **Model ids are never free text.** The picker and the write path both go through the provider's own list-models API (`LlmProviderModelsService`), so a typo fails at save time instead of at chat time, and the app ships no model catalog to go stale.

---

## Entity Schema

```ts
@Entity('llm_model_cards')
class LlmModelCard {
  id: number
  kind: 'system' | 'personal'
  ownerUserId: number | null
  displayName: string
  provider: LlmProviderId   // openai | gemini | anthropic
  model: string             // must appear in the provider's live model list
  temperature: number | null
  maxOutputTokens: number | null
  encryptedSecret: string | null   // AES-GCM payload for personal cards
  enabled: boolean
  supportsChatTools: boolean
  createdAt: Date
  updatedAt: Date
}

@Entity('llm_platform_settings')
class LlmPlatformSettings {
  id: number                // singleton row, id = 1
  defaultSystemModelCardId: number | null
}
```

---

## API Endpoints

### Admin (SuperAdmin guard)

| Method | Path | Description |
|---|---|---|
| `GET` | `/admin/llm-model-cards` | List all system cards |
| `POST` | `/admin/llm-model-cards` | Create a system model card |
| `PATCH` | `/admin/llm-model-cards/:id` | Update a system model card |
| `DELETE` | `/admin/llm-model-cards/:id` | Delete a system model card |
| `PUT` | `/admin/llm-platform-settings` | Set platform default card |

### Personal (user-scoped)

| Method | Path | Description |
|---|---|---|
| `GET` | `/users/me/llm-model-cards` | List user's personal cards |
| `POST` | `/users/me/llm-model-cards` | Create a personal BYOK card |
| `PATCH` | `/users/me/llm-model-cards/:id` | Update a personal card |
| `DELETE` | `/users/me/llm-model-cards/:id` | Delete a personal card |

### Catalog (any authenticated user)

| Method | Path | Description |
|---|---|---|
| `GET` | `/ai/llm-model-cards` | List enabled cards for picker (system + user's personal) |
| `POST` | `/ai/llm-model-cards/available-models` | List the models the provider offers, for the model picker |

### `POST /ai/llm-model-cards/available-models`

Body: `{ provider, apiKey?, modelCardId? }` → `LlmModelOption[]` (`{ id, label }`).

POST rather than GET because the body may carry an API key the user has typed but
not saved — a query string would put it in access logs, proxy logs, and browser
history. Throttled to 30/min per user via `UserThrottlerGuard`.

Credentials resolve in order: the supplied `apiKey`, then the key stored on
`modelCardId`, then the server env key. Two guards on the card path: a personal
card is readable only by its owner, and a card's key is never sent to a provider
the card isn't for.

| Provider | Endpoint | Auth | Filtering |
|---|---|---|---|
| `openai` | `GET https://api.openai.com/v1/models` | `Authorization: Bearer` | Denylist of non-chat name families — the response carries no capability metadata, only `{id, object, created, owned_by}`. Sorted by `created` desc. |
| `anthropic` | `GET https://api.anthropic.com/v1/models` | `x-api-key` + `anthropic-version: 2023-06-01` | None; the list is already chat-only. Pages via `has_more`/`last_id`. |
| `gemini` | `GET https://generativelanguage.googleapis.com/v1beta/models` | `x-goog-api-key` header (**not** `?key=`, which would log the secret) | Keeps models whose `supportedGenerationMethods` includes `generateContent`; when the field is absent, keeps the model and falls back to a name check. `models/` prefix stripped so the id matches what LangChain expects. Pages via `nextPageToken`. |

Results are cached for 10 minutes, keyed by provider plus a SHA-256 prefix of the
key (never the key itself). Provider failures surface as 503 with a short message,
scrubbed of the supplied credential.

---

## Service Logic

### `resolveForChat(session, userId): ResolvedLlmForChat`
- Uses session's `selectedModelCardId`, falling back to `llm_platform_settings.defaultSystemModelCardId`.
- Validates card is enabled and supports chat tools.
- Falls back to `GOOGLE_API_KEY` (Gemini) if no card is configured.

### `resolveForGeneration(userId, modelCardId?)`
- Same resolution logic as chat but does not require `supportsChatTools`.
- Used by AI generation module.

### `assertUserCanUseCard(cardId, userId, opts)`
- Throws if card disabled, missing chat-tools support (when required), or if personal card is not owned by the user.

### System card restrictions
- Cannot disable or delete the platform default card without changing the default first.

### Personal card encryption
- Secrets stored via `CredentialsCryptoService` using AES-256-GCM.
- Requires `LLM_CREDENTIALS_ENCRYPTION_KEY` env var (32-byte base64 or scrypt-stretched string).

### Model validation on write
- `createSystemCard`, `createPersonalCard`, and both update paths call `assertModelAllowed`, which rejects a model the provider's live list doesn't contain.
- The update path skips the provider call entirely unless the patch touches `provider` or `model`, so enable/disable and key rotation don't hit the network.
- Consequence: card writes depend on the provider being reachable. That is the intended trade-off — a provider outage blocks creating a card, but no unverifiable model id can be stored.

---

## Configuration / Env Variables

| Variable | Provider | Purpose |
|---|---|---|
| `GOOGLE_API_KEY` | gemini | System card credential; bootstrap fallback when no platform default is set |
| `OPENAI_API_KEY` | openai | System card credential |
| `ANTHROPIC_API_KEY` | anthropic | System card credential |
| `LLM_CREDENTIALS_ENCRYPTION_KEY` | — | AES-256-GCM key for personal BYOK secrets |

Each provider key also backs the model-list lookup for that provider when the card
carries no stored key.
