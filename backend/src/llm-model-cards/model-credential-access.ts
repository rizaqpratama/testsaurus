import { ModelCredentialAccess } from '../identity/public/model-credentials.types';
import { LlmModelCard } from '../intelligence/domain/llm-model-card.entity';

/** Copy only the authoritative credential/security projection across the context boundary. */
export function modelCredentialAccess(card: LlmModelCard): ModelCredentialAccess {
  return { kind: card.kind, ownerUserId: card.ownerUserId, provider: card.provider,
    enabled: card.enabled, encryptedSecret: card.encryptedSecret };
}
