import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';

@Injectable()
export class ListProjectCatalogCaseIdsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; scope: DatabaseTransactionScope }): Promise<number[]> {
    if (!input.scope) throw new Error('Catalog review participation requires an active scope');
    return this.transactions.within(input.scope, async () => { const rows = await this.source.query('SELECT id FROM test_cases WHERE "projectId" = $1 AND "deletedAt" IS NULL', [input.projectId]); return rows.map((row: { id: number }) => row.id); });
  }
}
