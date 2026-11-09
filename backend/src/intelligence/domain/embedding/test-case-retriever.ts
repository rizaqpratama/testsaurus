import { Document } from '@langchain/core/documents';
import { BaseRetriever, BaseRetrieverInput } from '@langchain/core/retrievers';
import { CallbackManagerForRetrieverRun } from '@langchain/core/callbacks/manager';
import { EmbeddingService } from './embedding.service';

export interface TestCaseRetrieverInput extends BaseRetrieverInput {
  projectId: number;
  limit?: number;
}

export class TestCaseRetriever extends BaseRetriever {
  lc_namespace = ['testsaurus', 'retrievers', 'test-case'];

  private readonly embeddingService: EmbeddingService;
  private readonly projectId: number;
  private readonly limit: number;

  constructor(fields: TestCaseRetrieverInput & { embeddingService: EmbeddingService }) {
    super(fields);
    this.embeddingService = fields.embeddingService;
    this.projectId = fields.projectId;
    this.limit = fields.limit ?? 10;
  }

  async _getRelevantDocuments(
    query: string,
    _runManager?: CallbackManagerForRetrieverRun,
  ): Promise<Document[]> {
    const hits = await this.embeddingService.searchByText(this.projectId, query, this.limit);
    return hits.map(
      (h) =>
        new Document({
          pageContent: `${h.refId}: ${h.title} [${h.status}/${h.priority}]`,
          metadata: {
            id: h.id,
            refId: h.refId,
            title: h.title,
            projectId: h.projectId,
            folderId: h.folderId,
            status: h.status,
            priority: h.priority,
            similarity: h.similarity,
          },
        }),
    );
  }
}
