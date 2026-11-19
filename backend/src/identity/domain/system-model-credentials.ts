import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModelCredentialProvider } from '../public/model-credentials.types';

export const MODEL_CREDENTIAL_ENV_KEYS: Record<ModelCredentialProvider, string> = {
  openai: 'OPENAI_API_KEY', gemini: 'GOOGLE_API_KEY', anthropic: 'ANTHROPIC_API_KEY',
};
export const MODEL_CREDENTIAL_LABELS: Record<ModelCredentialProvider, string> = {
  openai: 'OpenAI', gemini: 'Google Gemini', anthropic: 'Anthropic',
};

@Injectable()
export class SystemModelCredentials {
  constructor(private readonly config: ConfigService) {}
  optional(provider: ModelCredentialProvider): string | undefined {
    const name = MODEL_CREDENTIAL_ENV_KEYS[provider];
    if (!name) throw new BadRequestException(`Unsupported provider: ${provider}`);
    return this.config.get<string>(name);
  }
  required(provider: ModelCredentialProvider): string {
    const key = this.optional(provider);
    if (!key) throw new BadRequestException(`${MODEL_CREDENTIAL_ENV_KEYS[provider]} not configured`);
    return key;
  }
}
