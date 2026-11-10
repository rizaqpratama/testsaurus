import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { SimilarTestCase } from '../../domain/embedding/embedding.service';
import { SemanticSearchService } from '../../domain/embedding/semantic-search.service';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';

@Injectable()
export class FindSimilarTestCasesUseCase {
  private readonly logger = new Logger('TestCasesService');
  constructor(private readonly catalog: ExecutionCatalogFacade, @Optional() private readonly semanticSearchService?: SemanticSearchService) {}

  async execute(input: { id: number; limit: number }): Promise<SimilarTestCase[]> {
    const { id, limit } = input;
    const [tc] = await this.catalog.runnableDefinitions([id]);
    if (!tc) throw new NotFoundException(`Test case #${id} not found`);
    if (!this.semanticSearchService?.isEnabled) return [];
    try {
      const results = await this.semanticSearchService.findSimilar(id, tc.projectId, Math.min(limit, 50));
      // r.testCase.similarity already contains the Jaccard-blended score from rerankWithJaccard
      return results.map((r) => ({ ...r.testCase }));
    } catch (err: any) {
      this.logger.error(`findSimilar TC-${id}: ${err?.message ?? err}`, err?.stack);
      return [];
    }
  }
}
