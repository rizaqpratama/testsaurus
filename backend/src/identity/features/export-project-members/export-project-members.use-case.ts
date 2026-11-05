import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { ProjectMember } from '../../domain/project-member.entity';
import { IdentityBackupMember } from '../../public/identity-directory.types';
@Injectable()
export class ExportProjectMembersUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  async execute(input: { projectId: number; scope?: DatabaseTransactionScope }): Promise<IdentityBackupMember[]> {
    return this.transactions.within(input.scope, async () => {
      const rows = await this.source.getRepository(ProjectMember).find({
        where: { projectId: input.projectId }, relations: ['user', 'roles'], order: { createdAt: 'ASC' },
      });
      return rows.map(row => ({ id: row.id, userId: row.userId,
        userEmail: row.user?.email ?? null, userName: row.user?.name ?? null,
        roleNames: (row.roles ?? []).map(role => role.name) }));
    });
  }
}
