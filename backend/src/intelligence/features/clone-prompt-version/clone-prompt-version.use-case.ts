import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PromptVersion } from '../../domain/prompt-version.entity';
import { PromptBlock } from '../../domain/prompt-block.entity';
import { PromptBlocks } from '../../domain/prompt-blocks';

@Injectable()
export class ClonePromptVersionUseCase {
  constructor(
    @InjectRepository(PromptVersion)
    private readonly versionRepo: Repository<PromptVersion>,
    @InjectRepository(PromptBlock)
    private readonly blockRepo: Repository<PromptBlock>,
    private readonly prompts: PromptBlocks,
  ) {}

  async execute(input: { sourceId: number; label: string }): Promise<PromptVersion> {
    const { sourceId, label } = input;
    const source = await this.prompts.findOne(sourceId);

    const cloned = this.versionRepo.create({ label, isActive: false });
    const saved = await this.versionRepo.save(cloned);

    const blocks = source.blocks.map((b) =>
      this.blockRepo.create({ versionId: saved.id, key: b.key, content: b.content, position: b.position }),
    );
    await this.blockRepo.save(blocks);

    return this.prompts.findOne(saved.id);
  }
}
