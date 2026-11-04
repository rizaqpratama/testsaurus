import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';

@Injectable()
export class ClearProjectMembersUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  async execute(input: { projectId: number; scope: DatabaseTransactionScope }): Promise<void> {
    if (!input.scope) throw new Error('Identity restore participation requires an active scope');
    return this.transactions.within(input.scope, async () => {
      await this.source.query('DELETE FROM project_member_roles WHERE "projectMemberId" IN (SELECT id FROM project_members WHERE "projectId" = $1)', [input.projectId]);
      await this.source.query('DELETE FROM project_members WHERE "projectId" = $1', [input.projectId]);
    });
  }
}
