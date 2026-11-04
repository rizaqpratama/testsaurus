import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Tag } from '../../../tags/tag.entity';

@Injectable()
export class ListExecutionPlanTagsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { projectId: number }): Promise<Array<{ id: number; name: string }>> {
    return this.transactions.within(undefined, async () => {
      const rows = await this.source.getRepository(Tag).find({ where: { projectId: input.projectId }, select: ['id', 'name'] });
      return rows.map(({ id, name }) => ({ id, name }));
    });
  }
}
