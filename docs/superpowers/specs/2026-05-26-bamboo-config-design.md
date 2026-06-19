# Bamboo Configuration Design

Date: 2026-05-26
Status: Approved (brainstorming)
Owner: QA Platform

## 1. Scope and Goal

Add Bamboo configuration with:
- Global Bamboo base URL managed by environment variable.
- Per-user Bamboo credentials (Personal Access Token) managed in Settings -> Integrations.

Out of scope:
- Project-level Bamboo credentials.
- Per-user Bamboo base URL.
- Changes to existing Bamboo plan metadata model.

## 2. Decisions Confirmed

- Credential type: Personal Access Token only.
- Credential UI location: Settings -> Integrations (global per user).
- Global Bamboo URL source: system-wide env var only.

## 3. Existing Context

Current repository behavior:
- Bamboo plan metadata exists (suite-level plan/build URLs and plan mapping records).
- No dedicated Bamboo credential storage model exists.
- Frontend Expedio/Bamboo API client uses plain fetch calls and does not attach Bamboo auth headers.
- Jira integration already has per-user settings flow and token-style handling, which will be mirrored.

## 4. Proposed Architecture

### 4.1 Configuration Boundary

- Introduce `BAMBOO_BASE_URL` as backend environment configuration.
- Bamboo runtime actions that require Bamboo auth must read URL from this env var.
- If missing, backend returns a clear configuration error.

### 4.2 User Secret Boundary

- Add Bamboo PAT storage on user profile (nullable field).
- Do not expose raw PAT in read responses.
- Expose boolean capability/availability flag only (`hasBambooToken`).

### 4.3 Request-time Credential Resolution

For authenticated user-initiated Bamboo action:
1. Resolve `BAMBOO_BASE_URL` from env.
2. Resolve requesting user’s stored Bamboo PAT.
3. If either missing, fail fast with explicit actionable error.
4. Use PAT for Bamboo request auth.

## 5. Backend Design

### 5.1 Data Model

Add user-level Bamboo fields:
- `bambooToken`: string | null (sensitive, persisted server-side).

Read DTO behavior:
- Include `hasBambooToken: boolean`.
- Never return `bambooToken` value.

### 5.2 API Endpoints

Mirror Jira settings flow conventions:
- `PATCH /users/me/bamboo-settings`
  - Payload: `{ bambooToken: string }`
  - Behavior:
    - Trim incoming token.
    - Empty string clears stored token (`null`).
    - Non-empty saves token.
- `GET /users/me` (existing profile endpoint)
  - Return includes `hasBambooToken`.

### 5.3 Validation and Sanitization

- Require non-empty token only when setting a value.
- Allow explicit clear via empty string.
- Apply reasonable max-length guard similar to Jira token handling.
- Ensure token-like fields are redacted in error logging and diagnostics.

### 5.4 Error Contract

Standardized messages:
- Missing base URL:
  - “Bamboo is not configured by administrator.”
- Missing user PAT:
  - “Set Bamboo token in Settings -> Integrations.”
- Upstream auth failure (401/403):
  - “Bamboo authentication failed; recheck your PAT.”

## 6. Frontend Design

### 6.1 Settings UI

Add `BambooSettingsForm` in `Settings -> Integrations` following Jira form pattern.

Form behavior:
- Field: `Bamboo Personal Access Token` (masked input).
- Helper text for PAT generation location.
- If token already exists:
  - Show masked placeholder (e.g. `****************`).
  - Leave blank keeps existing token.

### 6.2 UX States

- Show saved/connected state based on `hasBambooToken`.
- Display backend-driven errors for:
  - Missing global Bamboo config.
  - Missing token.
  - Invalid/expired token.

### 6.3 Frontend API Layer

In `frontend/src/lib/api/users.ts`:
- Add `updateBambooSettings` calling `PATCH /users/me/bamboo-settings`.
- Reuse existing user refresh/rehydration pattern after save.

## 7. Security Considerations

- Never return raw Bamboo PAT in any response.
- Do not print token values to logs.
- Ensure redaction patterns include Bamboo token contexts.
- Audit entries (if present) should capture action metadata only (updated/cleared), not secrets.

## 8. Testing Strategy

### 8.1 Backend

- Unit tests:
  - Save trimmed token.
  - Clear token on empty string.
  - Return `hasBambooToken` without exposing token.
- Integration tests:
  - Bamboo flow fails with missing `BAMBOO_BASE_URL`.
  - Bamboo flow fails with missing user token.
  - Upstream 401/403 maps to user-actionable auth message.

### 8.2 Frontend

- Form tests:
  - Validation and submit behavior.
  - Masked token/keep-existing behavior.
  - Clear/display error states.
- API tests:
  - `updateBambooSettings` request path and payload contract.

## 9. Rollout Notes

- Add `BAMBOO_BASE_URL` to env examples and deployment configs.
- Backward compatible for existing users (default `null` token).
- No migration impact on existing Bamboo plan records.

## 10. Risks and Mitigations

- Risk: Users assume token is auto-tested on save.
  - Mitigation: clear UI copy that token validity is checked on Bamboo actions (or add future explicit “Test connection”).
- Risk: Ambiguous auth format across Bamboo deployments.
  - Mitigation: constrain v1 to PAT-only and document expected Bamboo auth mechanism.

## 11. Implementation Readiness

Design is scoped for a single implementation plan and aligned with existing Jira-style integration patterns.
