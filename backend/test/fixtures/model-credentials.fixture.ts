import { SystemModelCredentials } from '../../src/identity/domain/system-model-credentials';
import { ResolveChatCredentialsUseCase } from '../../src/identity/features/resolve-chat-credentials/resolve-chat-credentials.use-case';
import { ResolveModelDiscoveryCredentialsUseCase } from '../../src/identity/features/resolve-model-discovery-credentials/resolve-model-discovery-credentials.use-case';
import { SealModelCredentialsUseCase } from '../../src/identity/features/seal-model-credentials/seal-model-credentials.use-case';
import { ModelCredentialsFacade } from '../../src/identity/public/model-credentials.facade';

export function modelCredentialsFixture(config: any, crypto: any): ModelCredentialsFacade {
  const system = new SystemModelCredentials(config);
  return new ModelCredentialsFacade(new SealModelCredentialsUseCase(crypto), new ResolveChatCredentialsUseCase(crypto, system), new ResolveModelDiscoveryCredentialsUseCase(crypto, system), system);
}
