import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { ProjectMember } from '../../domain/project-member.entity';
import { Role } from '../../domain/role.entity';
import { User } from '../../domain/user.entity';
import { IdentityRestoreMember } from '../../public/identity-directory.types';
@Injectable()
export class RestoreProjectMembersUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  async execute(input: { projectId: number; members: IdentityRestoreMember[]; userEmails: string[]; scope: DatabaseTransactionScope }): Promise<Array<{ id: number; email: string }>> {
    if (!input.scope) throw new Error('Identity restore participation requires an active scope');
    return this.transactions.within(input.scope, async () => {
      const users = await this.source.getRepository(User).find({ where: { email: In(input.userEmails) } });
      const usersByEmail = new Map(users.map(user => [user.email.toLowerCase(), user]));
      const roles = await this.source.getRepository(Role).find();
      const rolesByName = new Map(roles.map(role => [role.name, role]));
      for (const member of input.members) {
        const user = member.userEmail ? usersByEmail.get(String(member.userEmail).toLowerCase()) : null;
        if (!user) continue;
        const inserted = await this.source.getRepository(ProjectMember).insert({ projectId: input.projectId, userId: user.id });
        const memberId = Number(inserted.identifiers[0].id);
        for (const roleName of member.roleNames ?? []) {
          const role = rolesByName.get(roleName);
          if (role) await this.source.query('INSERT INTO project_member_roles ("projectMemberId", "roleId") VALUES ($1, $2)', [memberId, role.id]);
        }
      }
      return users.map(user => ({ id: user.id, email: user.email }));
    });
  }
}
