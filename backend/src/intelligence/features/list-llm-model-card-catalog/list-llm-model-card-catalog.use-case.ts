import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmModelCard } from '../../domain/llm-model-card.entity';
import { LlmModelCards } from '../../domain/llm-model-cards';
import type { LlmProviderId } from '../../../llm-model-cards/llm-provider';
import type { LlmCatalogEntry } from '../../domain/llm-model-cards';

@Injectable()
export class ListLlmModelCardCatalogUseCase {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: { userId: number }): Promise<{ defaultSystemModelCardId: number | null; cards: LlmCatalogEntry[] }> {
    const { userId } = input;
    const settings = await this.models.getSettings();
    const system = await this.cardRepo.find({
      where: { kind: 'system', enabled: true },
      order: { displayName: 'ASC' },
    });
    const personal = await this.cardRepo.find({
      where: { kind: 'personal', ownerUserId: userId, enabled: true },
      order: { displayName: 'ASC' },
    });
    const defId = settings.defaultSystemModelCardId;
    const cards: LlmCatalogEntry[] = [
      ...system.map((c) => ({
        id: c.id,
        kind: c.kind as 'system' | 'personal',
        displayName: c.displayName,
        provider: c.provider as LlmProviderId,
        model: c.model,
        enabled: c.enabled,
        supportsChatTools: c.supportsChatTools,
        isDefault: defId === c.id,
      })),
      ...personal.map((c) => ({
        id: c.id,
        kind: c.kind as 'personal',
        displayName: c.displayName,
        provider: c.provider as LlmProviderId,
        model: c.model,
        enabled: c.enabled,
        supportsChatTools: c.supportsChatTools,
        isDefault: false,
      })),
    ];
    return { defaultSystemModelCardId: defId, cards };
  }
}
