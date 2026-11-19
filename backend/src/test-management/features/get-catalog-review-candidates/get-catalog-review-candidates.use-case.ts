import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { buildTestCaseFilterPredicates } from '../../domain/test-case-search.sql';
import { CatalogReviewCandidate, CatalogReviewFilter } from '../../public/catalog-review.types';
@Injectable()
export class GetCatalogReviewCandidatesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; filter: CatalogReviewFilter; scope: DatabaseTransactionScope }): Promise<CatalogReviewCandidate[]> {
    if (!input.scope) throw new Error('Catalog review participation requires an active scope');
    return this.transactions.within(input.scope, async () => {
      const params: unknown[] = [input.projectId];
      const predicates = buildTestCaseFilterPredicates(input.filter, value => { params.push(value); return `$${params.length}`; });
      if (input.filter.q?.trim()) { params.push(input.filter.q.trim()); const p = `$${params.length}`; predicates.push(`(strpos(lower(tc.title), lower(${p})) > 0 OR strpos(lower(COALESCE(NULLIF(tc."refId", ''), tc.id::text)), lower(${p})) > 0)`); }
      return this.source.query(`SELECT tc.id, tc."projectId", tc."refId", tc.title, tc."automationTestCoverage" FROM test_cases tc WHERE tc."projectId" = $1 AND tc."deletedAt" IS NULL ${predicates.length ? `AND ${predicates.join(' AND ')}` : ''}`, params);
    });
  }
}
