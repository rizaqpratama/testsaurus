import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';

@Injectable()
export class PromoteReviewedCatalogCaseUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; id: number; scope: DatabaseTransactionScope }): Promise<void> {
    if (!input.scope) throw new Error('Catalog review participation requires an active scope');
    return this.transactions.within(input.scope, async () => { await this.source.query(`UPDATE test_cases SET "automationTestCoverage" = 'auto', "updatedAt" = now() WHERE id = $1 AND "projectId" = $2`, [input.id, input.projectId]); });
  }
}
