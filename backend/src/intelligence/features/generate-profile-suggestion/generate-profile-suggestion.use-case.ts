import { Injectable } from '@nestjs/common';
import { TestCaseGeneration } from '../../domain/test-case-generation';

@Injectable()
export class GenerateProfileSuggestionUseCase {
  constructor(private readonly generation: TestCaseGeneration) {}

  execute(input: {
    projectId: number;
    userId: number;
    prompt: string;
    folderId?: number;
    modelCardId?: number;
  }): Promise<string> {
    return this.generation.generateProfileSuggestion(input);
  }
}
