import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestSuite } from '../../../test-suites/test-suite.entity';
import { CatalogSuite, SuiteSelection } from '../../public/execution-catalog.types';

@Injectable()
export class ResolveTestSuiteUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { selection: SuiteSelection }): Promise<CatalogSuite | null> {
    return this.transactions.within(undefined, async () => {
      const { id, projectId, defaultOnly } = input.selection;
      const row = await this.source.getRepository(TestSuite).findOne({ where: { ...(id !== undefined ? { id } : {}), ...(projectId !== undefined ? { projectId } : {}), ...(defaultOnly ? { isDefault: true } : {}) } });
      return row ? { id: row.id, name: row.name } : null;
    });
  }
}
