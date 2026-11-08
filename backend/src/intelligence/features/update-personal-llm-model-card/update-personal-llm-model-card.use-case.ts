import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ModelCredentialsFacade } from '../../../identity/public/model-credentials.facade';
import { UpdateLlmModelCardDto } from '../../domain/update-llm-model-card.dto';
import { LlmModelCard } from '../../domain/llm-model-card.entity';
import { LlmModelCards } from '../../domain/llm-model-cards';
import type { LlmProviderId } from '../../../llm-model-cards/llm-provider';
import type { LlmModelCardPublic } from '../../domain/llm-model-cards';

@Injectable()
export class UpdatePersonalLlmModelCardUseCase {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    private readonly credentials: ModelCredentialsFacade,
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: { id: number; userId: number; dto: UpdateLlmModelCardDto }): Promise<LlmModelCardPublic> {
    const { id, userId, dto } = input;
    const card = await this.cardRepo.findOne({ where: { id, kind: 'personal', ownerUserId: userId } });
    if (!card) throw new NotFoundException('Personal model card not found');
    await this.models.assertModelStillAllowed(card, dto, userId);
    if (dto.secret) {
      card.encryptedSecret = this.credentials.seal(dto.secret.apiKey);
    }
    const { secret: _s, clearCredentials: _c, ...rest } = dto;
    Object.assign(card, rest);
    const saved = await this.cardRepo.save(card);
    return this.models.toPublic(saved, false);
  }
}
