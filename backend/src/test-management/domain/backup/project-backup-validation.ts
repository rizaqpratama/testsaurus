import { Inject, Injectable } from '@nestjs/common';
import type { ProjectBackupValidationResult } from '@testsaurus/shared';
import { IdentityDirectoryFacade } from '../../../identity/public/identity-directory.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogBackupFacade } from '../../public/catalog-backup.facade';
import { BackupBundle } from './project-backup-archive';
import { requireBackupProject } from './project-backup-project';

/** Whether an archive can be restored into a project, and what the restore will skip. Shared by validation and restore. */
@Injectable()
export class ProjectBackupValidation {
  constructor(
    private readonly catalog: CatalogBackupFacade,
    private readonly identity: IdentityDirectoryFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
  ) {}

  async validate(projectId: number, bundle: BackupBundle): Promise<ProjectBackupValidationResult> {
    const project = await requireBackupProject(this.catalog, this.transactions, projectId);
    const memberEmails = bundle.members.map((item) => item.userEmail).filter(Boolean);
    const chatEmails = [...bundle.aiChatSessions.map((item) => item.userEmail), ...bundle.aiChatFeedback.map((item) => item.userEmail)].filter(Boolean);
    const users = await this.identity.usersByEmails([...new Set([...memberEmails, ...chatEmails])]);
    const userEmails = new Set(users.map((item) => item.email.toLowerCase()));
    const roleNames = new Set(await this.identity.roleNames());
    const unmatchedMemberEmails = [...new Set(memberEmails.filter((item) => !userEmails.has(String(item).toLowerCase())))];
    const unmatchedChatUserEmails = [...new Set(chatEmails.filter((item) => !userEmails.has(String(item).toLowerCase())))];
    const missingRoleNames = [...new Set(bundle.members.flatMap((item) => item.roleNames ?? []).filter((item) => !roleNames.has(item)))];
    const expectedFiles = [
      ...bundle.knowledgeDocuments.map((item) => item.filePath).filter(Boolean),
      ...bundle.testRuns.flatMap((run) => (run.items ?? []).flatMap((item: Record<string, any>) => (item.artifacts ?? []).map((artifact: Record<string, any>) => artifact.filePath).filter(Boolean))),
    ];
    const missingFiles = expectedFiles.filter((item) => !bundle.files.has(item));
    const warnings = [];
    if (unmatchedMemberEmails.length) warnings.push('Some project members will be skipped because their users do not exist on this system.');
    if (unmatchedChatUserEmails.length) warnings.push('Some AI chat history will be skipped because its users do not exist on this system.');
    if (missingRoleNames.length) warnings.push('Some member roles do not exist on this system and will be skipped.');
    return {
      schemaVersion: bundle.manifest.schemaVersion,
      sourceProjectName: bundle.manifest.sourceProject.name,
      targetProjectId: project.id,
      targetProjectName: project.name,
      sections: bundle.manifest.sections,
      unmatchedMemberEmails,
      unmatchedChatUserEmails,
      missingRoleNames,
      missingFiles,
      warnings,
      canRestore: missingFiles.length === 0,
    };
  }
}
