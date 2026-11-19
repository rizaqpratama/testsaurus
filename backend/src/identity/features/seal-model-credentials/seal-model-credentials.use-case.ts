import { Injectable } from '@nestjs/common';
import { CredentialsCryptoService } from '../../../platform/public/credentials-crypto.service';

@Injectable()
export class SealModelCredentialsUseCase {
  constructor(private readonly crypto: CredentialsCryptoService) {}
  execute(input: { apiKey: string }): string {
    this.crypto.assertReady();
    return this.crypto.encryptJson({ apiKey: input.apiKey });
  }
}
