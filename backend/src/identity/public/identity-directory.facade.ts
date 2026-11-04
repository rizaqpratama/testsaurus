import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { ClearProjectMembersUseCase } from '../features/clear-project-members/clear-project-members.use-case';
import { ExportProjectMembersUseCase } from '../features/export-project-members/export-project-members.use-case';
import { ListDirectoryUsersUseCase } from '../features/list-directory-users/list-directory-users.use-case';
import { ListIdentityRoleNamesUseCase } from '../features/list-identity-role-names/list-identity-role-names.use-case';
import { RestoreProjectMembersUseCase } from '../features/restore-project-members/restore-project-members.use-case';
import { IdentityBackupMember, IdentityDirectoryUser, IdentityRestoreMember } from './identity-directory.types';

@Injectable()
export class IdentityDirectoryFacade {
  constructor(private readonly users: ListDirectoryUsersUseCase,
    private readonly roles: ListIdentityRoleNamesUseCase,
    private readonly members: ExportProjectMembersUseCase,
    private readonly clear: ClearProjectMembersUseCase,
    private readonly restore: RestoreProjectMembersUseCase) {}
  usersByIds(ids: number[], scope?: DatabaseTransactionScope): Promise<IdentityDirectoryUser[]> {
    return this.users.execute({ selection: { ids }, scope });
  }
  usersByEmails(emails: string[], scope?: DatabaseTransactionScope): Promise<IdentityDirectoryUser[]> {
    return this.users.execute({ selection: { emails }, scope });
  }
  roleNames(scope?: DatabaseTransactionScope): Promise<string[]> { return this.roles.execute({ scope }); }
  exportMembers(projectId: number, scope?: DatabaseTransactionScope): Promise<IdentityBackupMember[]> {
    return this.members.execute({ projectId, scope });
  }
  clearMembers(projectId: number, scope: DatabaseTransactionScope): Promise<void> {
    return this.clear.execute({ projectId, scope });
  }
  restoreMembers(projectId: number, members: IdentityRestoreMember[], userEmails: string[], scope: DatabaseTransactionScope): Promise<Array<{ id: number; email: string }>> {
    return this.restore.execute({ projectId, members, userEmails, scope });
  }
}
