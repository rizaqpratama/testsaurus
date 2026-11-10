import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmModelCard } from '../../domain/llm-model-card.entity';

@Injectable()
export class DeletePersonalLlmModelCardUseCase {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
  ) {}

  async execute(input: { id: number; userId: number }): Promise<void> {
    const { id, userId } = input;
    const res = await this.cardRepo.delete({ id, kind: 'personal', ownerUserId: userId });
    if (!res.affected) throw new NotFoundException('Personal model card not found');
  }
}
