import { DataSource } from 'typeorm';
import { TypeOrmTransactionScopes } from '../../src/platform/database/typeorm-transaction-scopes';
import { DatabaseTransactionScopes } from '../../src/platform/public/database-transaction-scopes';
import { CountFilteredCatalogCasesUseCase } from '../../src/test-management/features/count-filtered-catalog-cases/count-filtered-catalog-cases.use-case';
import { GetCatalogHealthSourcesUseCase } from '../../src/test-management/features/get-catalog-health-sources/get-catalog-health-sources.use-case';
import { GetCatalogReviewCandidatesUseCase } from '../../src/test-management/features/get-catalog-review-candidates/get-catalog-review-candidates.use-case';
import { ListProjectCatalogCaseIdsUseCase } from '../../src/test-management/features/list-project-catalog-case-ids/list-project-catalog-case-ids.use-case';
import { LockCatalogProjectUseCase } from '../../src/test-management/features/lock-catalog-project/lock-catalog-project.use-case';
import { LockCatalogReviewCaseUseCase } from '../../src/test-management/features/lock-catalog-review-case/lock-catalog-review-case.use-case';
import { PromoteReviewedCatalogCaseUseCase } from '../../src/test-management/features/promote-reviewed-catalog-case/promote-reviewed-catalog-case.use-case';
import { CatalogReviewFacade } from '../../src/test-management/public/catalog-review.facade';

const fixtures = new WeakMap<DataSource, [CatalogReviewFacade, DatabaseTransactionScopes]>();
/** Real owner operations and real scoped runner borrowing for disposable PostgreSQL fixtures. */
export function catalogReviewDependencies(source: DataSource): [CatalogReviewFacade, DatabaseTransactionScopes] {
  const existing = fixtures.get(source);
  if (existing) return existing;
  const scopes = new TypeOrmTransactionScopes(source);
  scopes.onModuleInit();
  const result = createCatalogReviewDependencies(source, scopes);
  fixtures.set(source, result);
  return result;
}

export function createCatalogReviewDependencies(source: DataSource, scopes: DatabaseTransactionScopes): [CatalogReviewFacade, DatabaseTransactionScopes] {
  return [new CatalogReviewFacade(
    new LockCatalogProjectUseCase(source, scopes), new CountFilteredCatalogCasesUseCase(source, scopes),
    new GetCatalogHealthSourcesUseCase(source, scopes), new ListProjectCatalogCaseIdsUseCase(source, scopes),
    new GetCatalogReviewCandidatesUseCase(source, scopes), new LockCatalogReviewCaseUseCase(source, scopes),
    new PromoteReviewedCatalogCaseUseCase(source, scopes),
  ), scopes];
}
