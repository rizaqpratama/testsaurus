import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { CredentialsCryptoService } from '../../../platform/public/credentials-crypto.service';
import { SystemModelCredentials } from '../../domain/system-model-credentials';
import { ModelCredentialAccess } from '../../public/model-credentials.types';

@Injectable()
export class ResolveChatCredentialsUseCase {
  constructor(private readonly crypto: CredentialsCryptoService, private readonly system: SystemModelCredentials) {}
  execute(input: { card: ModelCredentialAccess; actingUserId: number }): string {
    const { card, actingUserId } = input;
    if (card.kind === 'personal' && card.ownerUserId !== actingUserId) throw new ForbiddenException('Not your model card');
    if (!card.enabled) throw new BadRequestException('Model card is disabled');
    if (!card.encryptedSecret) {
      if (card.kind === 'personal') throw new BadRequestException('Personal model card has no credentials');
      return this.system.required(card.provider);
    }
    const secret = this.crypto.decryptJson(card.encryptedSecret) as { apiKey?: string };
    if (!secret?.apiKey) throw new BadRequestException(card.kind === 'system' ? 'Stored model credentials are invalid' : 'Personal model credentials are invalid');
    return secret.apiKey;
  }
}
