import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmModelCard } from '../../domain/llm-model-card.entity';
import { LlmModelCards } from '../../domain/llm-model-cards';

@Injectable()
export class DeleteSystemLlmModelCardUseCase {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    private readonly models: LlmModelCards,
  ) {}

  async execute(input: { id: number }): Promise<void> {
    const { id } = input;
    const settings = await this.models.getSettings();
    if (settings.defaultSystemModelCardId === id) {
      throw new BadRequestException('Cannot delete the platform default model; change default first');
    }
    const res = await this.cardRepo.delete({ id, kind: 'system' });
    if (!res.affected) throw new NotFoundException('System model card not found');
  }
}
