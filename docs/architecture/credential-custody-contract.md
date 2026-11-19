# D-04 credential custody contract

Identity owns business credential interpretation and access policy. Platform owns the
unchanged encryption/hash mechanisms. Intelligence and other integration owners own
configuration, provider transport, endpoint selection and their aggregate row lifecycle.
Dependencies follow consumers → Identity public capabilities → Platform mechanisms;
Identity imports no consumer entity, repository or provider SDK.

## Existing-row persistence

Keep the existing columns and encryption formats. Identity seals a typed key into an
opaque string; the configuration owner persists that string atomically with its own
configuration row. Model card configuration plus `encryptedSecret`, and execution
notification configuration plus its sealed webhook, retain their existing row saves.
Do not split these operations into independently committed configuration/secret writes
or introduce a second ORM mapping/table just to relocate credential policy.

Intelligence owns the model-card row and persists the opaque payload on Identity's
behalf. It may test payload presence for `hasSecret` but may not decrypt or interpret it.
Before key use it copies only kind, owner id, provider, enabled status and sealed payload
into Identity's explicit security projection. That projection must come from the
configuration owner's authoritative read, never from an HTTP body or a foreign entity
passed unchanged. Identity public signatures expose no ORM model, repository or SDK.

Identity does not turn an existing multi-step operation into a new transaction. In
particular, system-card settings reads/default creation after the card save retain their
existing failure behavior. The atomicity guaranteed here is the original single card-row
save containing both configuration and sealed credential, not a new transaction around
all model-card orchestration.

## Purpose-specific use

- `ModelCredentialsFacade.forChat` preserves personal ownership and enabled checks,
  stored-key validation and provider environment fallback. Factories remain synchronous.
- `forDiscovery` preserves typed key → stored key → environment key precedence, personal
  ownership checks and provider matching before decryption. Discovery for a disabled
  card remains permitted as before; disabled chat use remains denied.
- Environment model credentials, including embedding/bootstrap use, are read through
  Identity. Provider endpoints and SDK construction stay in Intelligence.
- `GoogleChatCredentialsFacade` binds sealing/opening to the existing `google_chat`
  cipher purpose. Execution still validates destinations, authorizes configuration
  routes and controls its notification policy. Legacy plaintext reads remain compatible.
- `SystemIntegrationCredentialsFacade` supplies existing server-configured Atlassian
  bot and Cucumber fallback credentials. Their transport owners retain configured base
  URLs and existing fallback/initialization timing. User credential rows remain private
  Identity persistence behind `IdentityFacade`.
- Database/object-storage credentials and encryption master keys remain technical
  Platform configuration; they are not user/provider credential policy.

These capabilities are server-internal dependencies, not new HTTP endpoints. Existing
request authentication/scope metadata and public response redaction are preserved.

## Evidence and enforcement

Existing provider endpoint-pinning and key-selection suites exercise the real Identity
policies. Identity tests cover wrong owner/provider rejection before decryption, typed
key precedence, disabled-card purpose differences and real cipher round trips. Shared-row
save tests cover configuration plus credential in one save and no persistence on sealing
failure, including key rotation. Existing webhook and Cucumber/Jira suites remain active.

Architecture validation rejects direct business access to credential crypto mechanisms
and mechanically recognizable credential environment lookups outside Identity/Platform.
It does not replace review of dynamic construction or caller-supplied security projections.
The full configured startup comparison must be repeated for the credential checkpoint.
