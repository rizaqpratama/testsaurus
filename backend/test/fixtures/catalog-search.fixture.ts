import { DataSource } from 'typeorm';
import { DatabaseTransactionScopes } from '../../src/platform/public/database-transaction-scopes';
import { FindCatalogDuplicatesUseCase } from '../../src/test-management/features/find-catalog-duplicates/find-catalog-duplicates.use-case';
import { GetCatalogEmbeddingInputUseCase } from '../../src/test-management/features/get-catalog-embedding-input/get-catalog-embedding-input.use-case';
import { GetSemanticCatalogCandidatesUseCase } from '../../src/test-management/features/get-semantic-catalog-candidates/get-semantic-catalog-candidates.use-case';
import { InitializeCatalogSearchIndexUseCase } from '../../src/test-management/features/initialize-catalog-search-index/initialize-catalog-search-index.use-case';
import { ListCatalogIndexTargetsUseCase } from '../../src/test-management/features/list-catalog-index-targets/list-catalog-index-targets.use-case';
import { UpdateCatalogSearchDocumentUseCase } from '../../src/test-management/features/update-catalog-search-document/update-catalog-search-document.use-case';
import { CatalogSearchFacade } from '../../src/test-management/public/catalog-search.facade';

/** Real owner SQL over consumer query doubles; disposable PostgreSQL checks scores and leases. */
export function catalogSearchFixture(source: DataSource, scopes: DatabaseTransactionScopes): CatalogSearchFacade {
  return new CatalogSearchFacade(
    new InitializeCatalogSearchIndexUseCase(source, scopes),
    new ListCatalogIndexTargetsUseCase(source, scopes),
    new GetCatalogEmbeddingInputUseCase(source, scopes),
    new UpdateCatalogSearchDocumentUseCase(source, scopes),
    new GetSemanticCatalogCandidatesUseCase(source, scopes),
    new FindCatalogDuplicatesUseCase(source, scopes),
  );
}
