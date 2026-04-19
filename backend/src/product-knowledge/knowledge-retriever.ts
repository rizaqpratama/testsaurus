import { Document } from '@langchain/core/documents';
import { BaseRetriever, BaseRetrieverInput } from '@langchain/core/retrievers';
import { CallbackManagerForRetrieverRun } from '@langchain/core/callbacks/manager';
import { ProductKnowledgeService } from './product-knowledge.service';

export interface KnowledgeRetrieverInput extends BaseRetrieverInput {
  projectId: number;
  limit?: number;
}

export class KnowledgeRetriever extends BaseRetriever {
  lc_namespace = ['testsaurus', 'retrievers', 'knowledge'];

  private readonly knowledgeService: ProductKnowledgeService;
  private readonly projectId: number;
  private readonly limit: number;

  constructor(
    fields: KnowledgeRetrieverInput & { knowledgeService: ProductKnowledgeService },
  ) {
    super(fields);
    this.knowledgeService = fields.knowledgeService;
    this.projectId = fields.projectId;
    this.limit = fields.limit ?? 3;
  }

  async _getRelevantDocuments(
    query: string,
    _runManager?: CallbackManagerForRetrieverRun,
  ): Promise<Document[]> {
    const chunks = await this.knowledgeService.searchChunks(
      this.projectId,
      query,
      this.limit,
    );
    return chunks.map(
      (c) =>
        new Document({
          pageContent: c.content,
          metadata: {
            documentId: c.documentId,
            documentName: c.documentName,
          },
        }),
    );
  }
}
