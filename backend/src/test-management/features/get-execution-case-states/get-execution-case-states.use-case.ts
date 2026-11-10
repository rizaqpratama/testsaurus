import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestCase } from '../../domain/test-case.entity';
import { ExecutionCaseState } from '../../public/execution-catalog.types';

/** Trash-aware case facts for Execution's scope review: trashed cases are included, marked by `deletedAt`. */
@Injectable()
export class GetExecutionCaseStatesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { ids: number[]; withContent?: boolean; scope?: DatabaseTransactionScope }): Promise<ExecutionCaseState[]> {
    if (!input.ids.length) return [];
    return this.transactions.within(input.scope, async () => {
      const rows = await this.source.getRepository(TestCase).find({
        where: { id: In(input.ids) },
        relations: ['folder'],
        withDeleted: true,
      });
      return rows.map((row) => ({
        id: row.id, refId: row.refId, title: row.title, projectId: row.projectId,
        isEmbedded: row.isEmbedded, deletedAt: row.deletedAt,
        testSuiteId: row.folder?.testSuiteId ?? null,
        ...(input.withContent ? { content: row.content } : {}),
      }));
    });
  }
}
