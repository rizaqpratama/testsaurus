import { Injectable } from '@nestjs/common';
import { PromptVersion } from '../../domain/prompt-version.entity';
import { PromptBlocks } from '../../domain/prompt-blocks';

@Injectable()
export class GetPromptVersionUseCase {
  constructor(private readonly prompts: PromptBlocks) {}

  execute(input: { id: number }): Promise<PromptVersion> {
    const { id } = input;
    return this.prompts.findOne(id);
  }
}
