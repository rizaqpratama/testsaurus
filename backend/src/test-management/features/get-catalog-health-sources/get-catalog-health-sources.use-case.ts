import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogHealthSource } from '../../public/catalog-review.types';
@Injectable()
export class GetCatalogHealthSourcesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; scope: DatabaseTransactionScope }): Promise<CatalogHealthSource[]> {
    if (!input.scope) throw new Error('Catalog review participation requires an active scope');
    return this.transactions.within(input.scope, async () => { return this.source.query(`SELECT id, "refId", title, content FROM test_cases WHERE "projectId" = $1 AND "automationTestCoverage" = 'auto' AND status = 'active' AND "isEmbedded" = false AND "deletedAt" IS NULL ORDER BY id ASC`, [input.projectId]); });
  }
}
