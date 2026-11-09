import { Injectable, Optional } from '@nestjs/common';
import { EmbeddingService } from '../../domain/embedding/embedding.service';

@Injectable()
export class EmbedMissingProjectTestCasesUseCase {
  constructor(@Optional() private readonly embeddingService?: EmbeddingService) {}

  /** Embeds only the project's test cases that have no vector yet. */
  async execute(input: { projectId: number }) {
    const { projectId } = input;
    if (!this.embeddingService?.isEnabled) {
      return { total: 0, succeeded: 0, failed: 0, message: 'Embedding service not available' };
    }
    return this.embeddingService.embedMissing(projectId);
  }
}
