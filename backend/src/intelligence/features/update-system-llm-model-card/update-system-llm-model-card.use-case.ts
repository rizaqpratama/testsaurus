import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ModelCredentialsFacade } from '../../../identity/public/model-credentials.facade';
import { UpdateLlmModelCardDto } from '../../domain/update-llm-model-card.dto';
import { LlmModelCard } from '../../domain/llm-model-card.entity';
import { LlmModelCards } from '../../domain/llm-model-cards';
import type { LlmProviderId } from '../../../llm-model-cards/llm-provider';
import type { LlmModelCardPublic } from '../../domain/llm-model-cards';

@Injectable()
export class UpdateSystemLlmModelCardUseCase {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    private readonly credentials: ModelCredentialsFacade,
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: { id: number; dto: UpdateLlmModelCardDto }): Promise<LlmModelCardPublic> {
    const { id, dto } = input;
    const card = await this.cardRepo.findOne({ where: { id, kind: 'system' } });
    if (!card) throw new NotFoundException('System model card not found');
    if (dto.enabled === false) {
      const settings = await this.models.getSettings();
      if (settings.defaultSystemModelCardId === id) {
        throw new BadRequestException('Cannot disable the platform default model; set another default first');
      }
    }
    const { secret, clearCredentials, ...rest } = dto;
    await this.models.assertModelStillAllowed(card, dto, 0);
    if (clearCredentials === true) {
      card.encryptedSecret = null;
    }
    if (secret?.apiKey) {
      card.encryptedSecret = this.credentials.seal(secret.apiKey);
    }
    Object.assign(card, rest);
    const saved = await this.cardRepo.save(card);
    const settings = await this.models.getSettings();
    return this.models.toPublic(saved, settings.defaultSystemModelCardId === saved.id);
  }
}
