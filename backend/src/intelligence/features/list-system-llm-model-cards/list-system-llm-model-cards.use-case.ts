import { Injectable } from '@nestjs/common';
import { LlmModelCards } from '../../domain/llm-model-cards';
import type { LlmProviderId } from '../../../llm-model-cards/llm-provider';
import type { LlmModelCardPublic } from '../../domain/llm-model-cards';

@Injectable()
export class ListSystemLlmModelCardsUseCase {
  constructor(
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: Record<string, never>): Promise<LlmModelCardPublic[]> {
    const rows = await this.models.listAllSystemForAdmin();
    const settings = await this.models.getSettings();
    return rows.map((c) => this.models.toPublic(c, settings.defaultSystemModelCardId === c.id));
  }
}
