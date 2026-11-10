import { Injectable } from '@nestjs/common';
import { IntegrationCredentialsCryptoService } from '../../platform/public/integration-credentials-crypto.service';

/** Execution owns webhook configuration and destinations; Identity owns the sealed credential payload. */
@Injectable()
export class GoogleChatCredentialsFacade {
  constructor(private readonly crypto: IntegrationCredentialsCryptoService) {}
  assertReady(): void { this.crypto.assertReady(); }
  seal(webhookUrl: string): string { return this.crypto.encrypt('google_chat', webhookUrl); }
  open(sealedWebhook: string): string { return this.crypto.decrypt('google_chat', sealedWebhook); }
}
