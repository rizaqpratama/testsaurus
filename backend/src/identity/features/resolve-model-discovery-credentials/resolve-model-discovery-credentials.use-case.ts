import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CredentialsCryptoService } from '../../../platform/public/credentials-crypto.service';
import { MODEL_CREDENTIAL_ENV_KEYS, MODEL_CREDENTIAL_LABELS, SystemModelCredentials } from '../../domain/system-model-credentials';
import { ModelCredentialAccess, ModelCredentialProvider, ModelDiscoveryCredentialOptions } from '../../public/model-credentials.types';

@Injectable()
export class ResolveModelDiscoveryCredentialsUseCase {
  constructor(private readonly crypto: CredentialsCryptoService, private readonly system: SystemModelCredentials) {}
  execute(input: ModelDiscoveryCredentialOptions & { provider: ModelCredentialProvider; card?: ModelCredentialAccess | null }): string {
    const { provider, card } = input;
    const typed = input.apiKey?.trim();
    if (typed) return typed;
    if (input.modelCardId) {
      if (!card) throw new NotFoundException('Model card not found');
      if (card.kind === 'personal' && card.ownerUserId !== input.userId) throw new ForbiddenException('Not your model card');
      if (card.provider !== provider) throw new BadRequestException(`Model card ${input.modelCardId} is not a ${provider} card`);
      if (card.encryptedSecret) {
        const secret = this.crypto.decryptJson(card.encryptedSecret) as { apiKey?: string };
        const key = secret?.apiKey?.trim();
        if (key) return key;
      }
    }
    const envKey = this.system.optional(provider)?.trim();
    if (envKey) return envKey;
    throw new BadRequestException(`No credentials available to list ${MODEL_CREDENTIAL_LABELS[provider]} models. Enter an API key, or configure ${MODEL_CREDENTIAL_ENV_KEYS[provider]} on the server.`);
  }
}
