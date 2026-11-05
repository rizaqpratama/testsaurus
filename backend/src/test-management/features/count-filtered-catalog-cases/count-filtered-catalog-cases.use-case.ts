import { Inject, Injectable } from '@nestjs/common';
import { TestCaseFilter } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { buildSearchSql } from '../../domain/test-case-search.sql';
@Injectable()
export class CountFilteredCatalogCasesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; filter: TestCaseFilter; scope: DatabaseTransactionScope }): Promise<number> {
    if (!input.scope) throw new Error('Catalog review participation requires an active scope');
    return this.transactions.within(input.scope, async () => { const { coverage, ...filter } = input.filter; const { countSql, params } = buildSearchSql({ ...filter, projectId: input.projectId, automationTestCoverage: coverage }); const [row] = await this.source.query(countSql, params); return Number(row.total); });
  }
}
