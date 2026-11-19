import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';

@Injectable()
export class ClearBackupCatalogUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; scope: DatabaseTransactionScope }): Promise<void> {
    if (!input.scope) throw new Error('Catalog restore participation requires an active scope');
    return this.transactions.within(input.scope, async () => {
      const { projectId } = input;
      await this.source.query('DELETE FROM test_case_tags WHERE "testCaseId" IN (SELECT id FROM test_cases WHERE "projectId" = $1)', [projectId]);
      await this.source.query('DELETE FROM test_cases WHERE "projectId" = $1', [projectId]);
      await this.source.query('DELETE FROM tags WHERE "projectId" = $1', [projectId]);
      await this.source.query('DELETE FROM folders WHERE "projectId" = $1', [projectId]);
    });
  }
}
