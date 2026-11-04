import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestCase } from '../../../test-cases/test-case.entity';

@Injectable()
export class GetExecutionCaseContentsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { ids: number[] }): Promise<Array<{ id: number; content: string }>> {
    return this.transactions.within(undefined, async () => {
      const rows = await this.source.getRepository(TestCase).find({ where: { id: In(input.ids) }, select: ['id', 'content'] });
      return rows.map(({ id, content }) => ({ id, content }));
    });
  }
}
