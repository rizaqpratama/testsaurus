import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PromptVersion } from '../../domain/prompt-version.entity';
import { PromptBlock } from '../../domain/prompt-block.entity';
import { UpdatePromptBlockDto } from './update-prompt-block.dto';
import { PromptBlocks } from '../../domain/prompt-blocks';

@Injectable()
export class UpdatePromptBlockUseCase {
  constructor(
    @InjectRepository(PromptVersion)
    private readonly versionRepo: Repository<PromptVersion>,
    @InjectRepository(PromptBlock)
    private readonly blockRepo: Repository<PromptBlock>,
    private readonly prompts: PromptBlocks,
  ) {}

  async execute(input: { versionId: number; blockId: number; dto: UpdatePromptBlockDto }): Promise<PromptBlock> {
    const { versionId, blockId, dto } = input;
    const block = await this.blockRepo.findOne({ where: { id: blockId, versionId } });
    if (!block) throw new NotFoundException(`Block ${blockId} not found in version ${versionId}`);

    block.content = dto.content;
    const saved = await this.blockRepo.save(block);

    const version = await this.versionRepo.findOne({ where: { id: versionId } });
    if (version?.isActive) this.prompts.invalidateCache();

    return saved;
  }
}
