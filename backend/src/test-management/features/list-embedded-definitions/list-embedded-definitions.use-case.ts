import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestCase } from '../../../test-cases/test-case.entity';

@Injectable()
export class ListEmbeddedDefinitionsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { projectId: number }): Promise<Array<{ title: string; content: string }>> {
    return this.transactions.within(undefined, async () => {
      const rows = await this.source.getRepository(TestCase).find({ where: { projectId: input.projectId, isEmbedded: true }, select: ['title', 'content'] });
      return (Array.isArray(rows) ? rows : []).map(({ title, content }) => ({ title, content }));
    });
  }
}
