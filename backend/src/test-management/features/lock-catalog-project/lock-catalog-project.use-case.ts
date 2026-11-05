import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Project } from '../../domain/project.entity';
@Injectable()
export class LockCatalogProjectUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; scope: DatabaseTransactionScope }): Promise<boolean> {
    if (!input.scope) throw new Error('Catalog review participation requires an active scope');
    return this.transactions.within(input.scope, async () => { return !!await this.source.getRepository(Project).findOne({ select: { id: true }, where: { id: input.projectId }, lock: { mode: 'pessimistic_write' } }); });
  }
}
