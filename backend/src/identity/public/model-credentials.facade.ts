import { Injectable } from '@nestjs/common';
import { SystemModelCredentials } from '../domain/system-model-credentials';
import { ResolveChatCredentialsUseCase } from '../features/resolve-chat-credentials/resolve-chat-credentials.use-case';
import { ResolveModelDiscoveryCredentialsUseCase } from '../features/resolve-model-discovery-credentials/resolve-model-discovery-credentials.use-case';
import { SealModelCredentialsUseCase } from '../features/seal-model-credentials/seal-model-credentials.use-case';
import { ModelCredentialAccess, ModelCredentialProvider, ModelDiscoveryCredentialOptions } from './model-credentials.types';

@Injectable()
export class ModelCredentialsFacade {
  constructor(
    private readonly sealCredentials: SealModelCredentialsUseCase,
    private readonly chatCredentials: ResolveChatCredentialsUseCase,
    private readonly discoveryCredentials: ResolveModelDiscoveryCredentialsUseCase,
    private readonly system: SystemModelCredentials,
  ) {}
  seal(apiKey: string): string { return this.sealCredentials.execute({ apiKey }); }
  forChat(card: ModelCredentialAccess, actingUserId: number): string { return this.chatCredentials.execute({ card, actingUserId }); }
  forDiscovery(provider: ModelCredentialProvider, options: ModelDiscoveryCredentialOptions, card?: ModelCredentialAccess | null): string {
    return this.discoveryCredentials.execute({ provider, ...options, card });
  }
  optionalSystemKey(provider: ModelCredentialProvider): string | undefined { return this.system.optional(provider); }
  systemKey(provider: ModelCredentialProvider): string { return this.system.required(provider); }
  hasSystemKey(provider: ModelCredentialProvider): boolean { return !!this.system.optional(provider); }
}
