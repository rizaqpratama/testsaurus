import { Injectable } from '@nestjs/common';
import { LlmModelCards } from '../../domain/llm-model-cards';
import type { LlmProviderId } from '../../../llm-model-cards/llm-provider';
import type { LlmModelCardPublic } from '../../domain/llm-model-cards';

@Injectable()
export class ListPersonalLlmModelCardsUseCase {
  constructor(
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: { userId: number }): Promise<LlmModelCardPublic[]> {
    const { userId } = input;
    const rows = await this.models.listPersonalCards(userId);
    return rows.map((c) => this.models.toPublic(c, false));
  }
}
