import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';

@Injectable()
export class ListCatalogIndexTargetsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId?: number; scope?: DatabaseTransactionScope }): Promise<number[]> {
    return this.transactions.within(input.scope, async () => {
      const rows = await this.source.query<Array<{ id: number }>>(
        'SELECT id FROM test_cases WHERE "deletedAt" IS NULL AND ($1::int IS NULL OR "projectId" = $1)', [input.projectId ?? null]);
      return rows.map(row => row.id);
    });
  }
}
