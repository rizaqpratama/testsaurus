import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PromptVersion } from '../../domain/prompt-version.entity';
import { PromptBlocks } from '../../domain/prompt-blocks';

@Injectable()
export class DeletePromptVersionUseCase {
  constructor(
    @InjectRepository(PromptVersion)
    private readonly versionRepo: Repository<PromptVersion>,
    private readonly prompts: PromptBlocks,
  ) {}

  async execute(input: { id: number }): Promise<void> {
    const { id } = input;
    const version = await this.prompts.findOne(id);
    if (version.isActive) throw new BadRequestException('Cannot delete the active prompt version');
    await this.versionRepo.remove(version);
  }
}
