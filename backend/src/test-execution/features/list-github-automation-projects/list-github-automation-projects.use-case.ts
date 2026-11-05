import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
@Injectable()
export class ListGithubAutomationProjectsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes) { }
  async execute(input: { scope: DatabaseTransactionScope }): Promise<number[]> {
    return this.scopes.within(input.scope, async () => {
      const rows = await this.source.query(`SELECT DISTINCT r."projectId" AS "projectId" FROM test_run_executions e
    INNER JOIN test_runs r ON r.id = e."testRunId" WHERE e.trigger = 'github' AND r."executionMode" = 'automated'`);
      return rows.map((row: { projectId: number }) => row.projectId);
    });
  }
}
