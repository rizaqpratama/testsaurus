# LLM Model Cards Module

**Path**: `backend/src/llm-model-cards/`  
**Controllers**: `AdminLlmModelCardsController`, `UserLlmModelCardsController`, `LlmModelCardsCatalogController`  
**Service**: `LlmModelCardsService`  
**Entities**: `LlmModelCard`, `LlmPlatformSettings`

---

## Overview

Manages LLM model configurations with two card kinds: **system** (platform-wide, env-backed credentials) and **personal** (user BYOK, AES-256-GCM encrypted secrets). Provides model resolution for chat and generation, plus a catalog picker for users.

---

## Entity Schema

```ts
@Entity('llm_model_cards')
class LlmModelCard {
  id: number
  kind: 'system' | 'personal'
  ownerUserId: number | null
  displayName: string
  provider: LlmProviderId   // openai | gemini | anthropic | minimax | glm | ollama
  model: string
  baseUrl: string | null
  glmApiMode: 'zhipu' | 'openai_compat' | null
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

---

## Configuration / Env Variables

| Variable | Provider | Purpose |
|---|---|---|
| `GOOGLE_API_KEY` | gemini | Fallback when no platform default is set |
| `OPENAI_API_KEY` | openai | System card credential |
| `ANTHROPIC_API_KEY` | anthropic | System card credential |
| `MINIMAX_API_KEY` / `MINIMAX_GROUP_ID` | minimax | System card credential |
| `ZHIPUAI_API_KEY` | glm (zhipu mode) | System card credential |
| `GLM_OPENAI_COMPAT_API_KEY` | glm (OpenAI-compat) | System card credential |
| `OLLAMA_BASE_URL` | ollama | Default base URL when card omits `baseUrl` |
| `LLM_CREDENTIALS_ENCRYPTION_KEY` | — | AES-256-GCM key for personal BYOK secrets |
