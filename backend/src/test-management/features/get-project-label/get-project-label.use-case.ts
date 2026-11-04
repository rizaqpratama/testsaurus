import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Project } from '../../../projects/project.entity';

@Injectable()
export class GetProjectLabelUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  execute(input: { projectId: number }): Promise<{ id: number; name: string } | null> {
    return this.transactions.within(undefined, async () => {
      const row = await this.source.getRepository(Project).findOne({ where: { id: input.projectId } });
      return row ? { id: row.id, name: row.name } : null;
    });
  }
}
