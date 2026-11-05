import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { FindCatalogDuplicatesUseCase } from '../features/find-catalog-duplicates/find-catalog-duplicates.use-case';
import { GetCatalogEmbeddingInputUseCase } from '../features/get-catalog-embedding-input/get-catalog-embedding-input.use-case';
import { GetSemanticCatalogCandidatesUseCase } from '../features/get-semantic-catalog-candidates/get-semantic-catalog-candidates.use-case';
import { InitializeCatalogSearchIndexUseCase } from '../features/initialize-catalog-search-index/initialize-catalog-search-index.use-case';
import { ListCatalogIndexTargetsUseCase } from '../features/list-catalog-index-targets/list-catalog-index-targets.use-case';
import { UpdateCatalogSearchDocumentUseCase } from '../features/update-catalog-search-document/update-catalog-search-document.use-case';
import { CatalogEmbeddingInput, CatalogSearchDocument, CatalogSemanticCandidate, CatalogSemanticSelection } from './catalog-search.types';

/** Catalog-owned filtering and text/tag evidence. No vectors, SQL or persistence handles cross this boundary. */
@Injectable()
export class CatalogSearchFacade {
  constructor(private readonly initialize: InitializeCatalogSearchIndexUseCase,
    private readonly targets: ListCatalogIndexTargetsUseCase,
    private readonly input: GetCatalogEmbeddingInputUseCase,
    private readonly update: UpdateCatalogSearchDocumentUseCase,
    private readonly selection: GetSemanticCatalogCandidatesUseCase,
    private readonly duplicateLookup: FindCatalogDuplicatesUseCase) { }
  initializeSearchIndex(): Promise<void> { return this.initialize.execute({}); }
  indexTargets(projectId?: number, scope?: DatabaseTransactionScope): Promise<number[]> {
    return this.targets.execute({ projectId, scope });
  }
  embeddingInput(id: number, scope?: DatabaseTransactionScope): Promise<CatalogEmbeddingInput | null> {
    return this.input.execute({ id, scope });
  }
  updateSearchDocument(document: CatalogSearchDocument, scope?: DatabaseTransactionScope): Promise<void> {
    return this.update.execute({ document, scope });
  }
  semanticCandidates(selection: CatalogSemanticSelection, scope?: DatabaseTransactionScope, page?: { afterId?: number; size: number }): Promise<CatalogSemanticCandidate[]> {
    return this.selection.execute({ selection, scope, page });
  }
  duplicates(fingerprint: string, projectId: number, excludeId?: number): Promise<Array<{ id: number; refId: string; title: string }>> {
    return this.duplicateLookup.execute({ fingerprint, projectId, excludeId });
  }
}
