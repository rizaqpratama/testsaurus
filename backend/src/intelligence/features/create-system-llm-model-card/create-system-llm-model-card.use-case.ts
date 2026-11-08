import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ModelCredentialsFacade } from '../../../identity/public/model-credentials.facade';
import { CreateLlmModelCardDto } from '../../domain/create-llm-model-card.dto';
import { LlmModelCard } from '../../domain/llm-model-card.entity';
import { LlmModelCards } from '../../domain/llm-model-cards';
import type { LlmProviderId } from '../../../llm-model-cards/llm-provider';
import type { LlmModelCardPublic } from '../../domain/llm-model-cards';

@Injectable()
export class CreateSystemLlmModelCardUseCase {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    private readonly credentials: ModelCredentialsFacade,
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: { dto: CreateLlmModelCardDto }): Promise<LlmModelCardPublic> {
    const { dto } = input;
    // No card exists yet, so this lists with the supplied key or the server env key.
    await this.models.assertModelAllowed(dto.provider, dto.model, { apiKey: dto.secret?.apiKey, userId: 0 });

    let encryptedSecret: string | null = null;
    if (dto.secret?.apiKey) {
      encryptedSecret = this.credentials.seal(dto.secret.apiKey);
    }
    const row = this.cardRepo.create({
      kind: 'system',
      ownerUserId: null,
      displayName: dto.displayName,
      provider: dto.provider,
      model: dto.model,
      temperature: dto.temperature ?? null,
      maxOutputTokens: dto.maxOutputTokens ?? null,
      encryptedSecret,
      enabled: dto.enabled ?? true,
      supportsChatTools: dto.supportsChatTools ?? true,
    });
    const saved = await this.cardRepo.save(row);
    const settings = await this.models.getSettings();
    return this.models.toPublic(saved, settings.defaultSystemModelCardId === saved.id);
  }
}
