import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ModelCredentialsFacade } from '../../../identity/public/model-credentials.facade';
import { CreatePersonalLlmModelCardDto } from '../../domain/create-llm-model-card.dto';
import { LlmModelCard } from '../../domain/llm-model-card.entity';
import { LlmModelCards } from '../../domain/llm-model-cards';
import type { LlmProviderId } from '../../../llm-model-cards/llm-provider';
import type { LlmModelCardPublic } from '../../domain/llm-model-cards';

@Injectable()
export class CreatePersonalLlmModelCardUseCase {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    private readonly credentials: ModelCredentialsFacade,
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: { userId: number; dto: CreatePersonalLlmModelCardDto }): Promise<LlmModelCardPublic> {
    const { userId, dto } = input;
    await this.models.assertModelAllowed(dto.provider, dto.model, { apiKey: dto.secret.apiKey, userId });
    const encrypted = this.credentials.seal(dto.secret.apiKey);
    const row = this.cardRepo.create({
      kind: 'personal',
      ownerUserId: userId,
      displayName: dto.displayName,
      provider: dto.provider,
      model: dto.model,
      temperature: dto.temperature ?? null,
      maxOutputTokens: dto.maxOutputTokens ?? null,
      encryptedSecret: encrypted,
      enabled: true,
      supportsChatTools: dto.supportsChatTools ?? true,
    });
    const saved = await this.cardRepo.save(row);
    return this.models.toPublic(saved, false);
  }
}
