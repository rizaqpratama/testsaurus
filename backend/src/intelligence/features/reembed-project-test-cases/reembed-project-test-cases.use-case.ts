import { Injectable, Optional } from '@nestjs/common';
import { EmbeddingService } from '../../domain/embedding/embedding.service';

@Injectable()
export class ReembedProjectTestCasesUseCase {
  constructor(@Optional() private readonly embeddingService?: EmbeddingService) {}

  async execute(input: { projectId: number }) {
    const { projectId } = input;
    if (!this.embeddingService?.isEnabled) {
      return { total: 0, succeeded: 0, failed: 0, message: 'Embedding service not available' };
    }
    return this.embeddingService.reembedProject(projectId);
  }
}
