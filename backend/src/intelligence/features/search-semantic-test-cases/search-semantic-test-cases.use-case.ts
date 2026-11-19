import { Injectable, Optional } from '@nestjs/common';
import { SimilarTestCase } from '../../domain/embedding/embedding.service';
import { SemanticSearchService } from '../../domain/embedding/semantic-search.service';

@Injectable()
export class SearchSemanticTestCasesUseCase {
  constructor(@Optional() private readonly semanticSearchService?: SemanticSearchService) {}

  /** Filters mirror the keyword search, so the ⌘K controls mean the same in both modes. */
  async execute(input: { projectId: number; query: string; limit: number; filters?: { tags?: string[]; status?: string[]; priority?: string[]; automationTestCoverage?: string[]; folderId?: number; metadata?: { key: string; value: string }[] } }): Promise<SimilarTestCase[]> {
    const { projectId, query, limit, filters = {} } = input;
    if (!this.semanticSearchService?.isEnabled) return [];
    const results = await this.semanticSearchService.search({
      query: query.trim(),
      projectId,
      ...filters,
      topK: Math.min(limit, 50),
    });
    return results.map((r) => ({ ...r.testCase, similarity: r.vectorScore }));
  }
}
