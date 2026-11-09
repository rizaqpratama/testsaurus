import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmModelCard } from '../../domain/llm-model-card.entity';
import { LlmPlatformSettings } from '../../domain/llm-platform-settings.entity';
import { LlmModelCards } from '../../domain/llm-model-cards';

@Injectable()
export class SetPlatformDefaultLlmModelUseCase {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    @InjectRepository(LlmPlatformSettings)
    private readonly settingsRepo: Repository<LlmPlatformSettings>,
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: { cardId: number }): Promise<LlmPlatformSettings> {
    const { cardId } = input;
    const card = await this.cardRepo.findOne({ where: { id: cardId, kind: 'system' } });
    if (!card) throw new NotFoundException('System model card not found');
    if (!card.enabled) throw new BadRequestException('Cannot set a disabled card as default');
    const settings = await this.models.getSettings();
    settings.defaultSystemModelCardId = cardId;
    return this.settingsRepo.save(settings);
  }
}
