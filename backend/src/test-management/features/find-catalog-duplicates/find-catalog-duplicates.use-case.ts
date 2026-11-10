import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';

@Injectable()
export class FindCatalogDuplicatesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { fingerprint: string; projectId: number; excludeId?: number; scope?: DatabaseTransactionScope }): Promise<Array<{ id: number; refId: string; title: string }>> {
    return this.transactions.within(input.scope, async () => {
      const rows = await this.source.query<{ id: number; refId: string; title: string }[]>(
        `
      SELECT id, "refId", title
      FROM test_cases
      WHERE fingerprint = $1
        AND "deletedAt" IS NULL
        AND "projectId" = $2
        ${input.excludeId != null ? 'AND id != $3' : ''}
      `,
        input.excludeId != null ? [input.fingerprint, input.projectId, input.excludeId] : [input.fingerprint, input.projectId],
      );

      return rows;
    });
  }
}
