import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogReviewCandidate } from '../../public/catalog-review.types';
@Injectable()
export class LockCatalogReviewCaseUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; id: number; scope: DatabaseTransactionScope }): Promise<CatalogReviewCandidate | null> {
    if (!input.scope) throw new Error('Catalog review participation requires an active scope');
    return this.transactions.within(input.scope, async () => { const [row] = await this.source.query('SELECT id, "projectId", "refId", title, "automationTestCoverage" FROM test_cases WHERE id = $1 AND "projectId" = $2 AND "deletedAt" IS NULL FOR UPDATE', [input.id, input.projectId]); return row ?? null; });
  }
}
