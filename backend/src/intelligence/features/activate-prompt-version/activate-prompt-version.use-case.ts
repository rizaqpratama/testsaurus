import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PromptVersion } from '../../domain/prompt-version.entity';
import { PromptBlocks } from '../../domain/prompt-blocks';

@Injectable()
export class ActivatePromptVersionUseCase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly prompts: PromptBlocks,
  ) {}

  async execute(input: { id: number }): Promise<PromptVersion> {
    const { id } = input;
    const target = await this.prompts.findOne(id);

    await this.dataSource.transaction(async (em) => {
      await em.createQueryBuilder().update(PromptVersion).set({ isActive: false }).execute();
      await em.update(PromptVersion, { id }, { isActive: true });
    });

    this.prompts.invalidateCache();
    target.isActive = true;
    return target;
  }
}
