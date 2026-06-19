# Prompt Templates Module

**Path**: `backend/src/prompt-templates/`  
**Controller**: `PromptTemplatesController`  
**Service**: `PromptTemplatesService`  
**Entities**: `PromptVersion`, `PromptBlock`

---

## Overview

Admin-managed prompt versioning for the AI chat system. Prompts are split into ordered blocks (base skill, core, generation, page guidance, knowledge, deletion, editing). Only one version is active at a time; the active blocks are cached in-memory for 60 seconds.

---

## Entity Schema

```ts
@Entity('prompt_versions')
class PromptVersion {
  id: number
  label: string
  isActive: boolean
  blocks: PromptBlock[]
  createdAt: Date
  updatedAt: Date
}

@Entity('prompt_blocks')
class PromptBlock {
  id: number
  versionId: number
  key: string              // e.g. 'base', 'core', 'generation'
  content: string
  position: number
}
```

---

## API Endpoints

| Method | Path | Guard | Description |
|---|---|---|---|
| `GET` | `/admin/prompts/versions` | SuperAdmin | List all versions with block counts |
| `GET` | `/admin/prompts/versions/:id` | SuperAdmin | Get version with blocks sorted by position |
| `POST` | `/admin/prompts/versions/:id/clone` | SuperAdmin | Clone a version with a new label |
| `POST` | `/admin/prompts/versions/:id/activate` | SuperAdmin | Activate version (deactivates all others) |
| `PATCH` | `/admin/prompts/versions/:versionId/blocks/:blockId` | SuperAdmin | Update block content |
| `DELETE` | `/admin/prompts/versions/:id` | SuperAdmin | Delete version (cannot delete active) |

---

## Service Logic

### `seedFromDefaults()` (called on `OnModuleInit`)
- If no versions exist, creates version `PROMPT_VERSION` with blocks seeded from `BASE_SKILL` and `PROMPT_SKILLS` constants in `ai-chat/prompt-skills.ts`.

### `getActiveBlocks()`
- Returns cached blocks if within 60-second TTL.
- Otherwise queries the active `PromptVersion` with its `blocks` relation, builds a `Record<key, content>` map, and stores in cache.

### `activateVersion(id)`
- Runs in a transaction: deactivates all versions, then activates the target.
- Invalidates the in-memory cache.

### `updateBlock(versionId, blockId, dto)`
- Updates block content; invalidates cache only if the version is active.

### Block order
Fixed precedence: `['base', 'core', 'generation', 'pageGuidance', 'knowledge', 'deletion', 'editing']`.
