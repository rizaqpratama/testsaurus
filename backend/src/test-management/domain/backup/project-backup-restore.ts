import { Inject, Injectable } from '@nestjs/common';
import type { ProjectBackupRestoreResult, ProjectBackupValidationResult } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { IdentityDirectoryFacade } from '../../../identity/public/identity-directory.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { StorageService } from '../../../platform/public/storage.service';
import { CatalogBackupFacade } from '../../public/catalog-backup.facade';
import { CatalogBackupProject } from '../../public/catalog-backup.types';
import { ProjectBackupParticipants } from '../../public/project-backup-participants';
import { BackupBundle } from './project-backup-archive';

/**
 * The restore coordinator. It holds the one database transaction, the restore order
 * across every participant (clear, then rebuild with ID remapping) and the upload
 * compensation list. Participants perform their own persistence work under the
 * opaque transaction scope; object storage is not atomic, so objects uploaded
 * during a failed restore are deleted and committed files are never removed.
 * Knowledge restoration and embedding run after commit.
 */
@Injectable()
export class ProjectBackupRestoreCoordinator {
  constructor(
    private readonly auditLedger: IdentityAuditFacade,
    private readonly catalog: CatalogBackupFacade,
    private readonly identity: IdentityDirectoryFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly participants: ProjectBackupParticipants,
  ) {}

  async restore(input: {
    projectId: number;
    project: Pick<CatalogBackupProject, 'name' | 'githubRepoOwner'>;
    bundle: BackupBundle;
    validation: ProjectBackupValidationResult;
    actorUserId: number | null;
  }): Promise<ProjectBackupRestoreResult> {
    const { projectId, project, bundle, validation, actorUserId } = input;
    const uploadedKeys: string[] = [];
    const warnings = [...validation.warnings];
    let restoredKnowledge: Array<{ id: number; content: string }>;
    try {
      restoredKnowledge = await this.dataSource.transaction(async () => {
        const scope = this.transactions.current();
        if (!scope) throw new Error('Backup restore requires an active transaction scope');
        await this.catalog.applyProjectSettings(projectId, bundle.project, scope);
        await this.auditLedger.clearProject(scope, projectId);
        await this.participants.intelligenceParticipant.clearProject(scope, projectId);
        await this.participants.executionParticipant.clearProject(scope, projectId);
        await this.catalog.clearCatalog(projectId, scope);
        await this.identity.clearMembers(projectId, scope);

        const preparation = await this.catalog.prepareRestore(projectId, bundle.folders, bundle.tags, scope);
        const folderMap = new Map(preparation.folderIds.map(({ sourceId, targetId }) => [sourceId, targetId]));
        const tagMap = new Map(preparation.tagIds.map(({ sourceId, targetId }) => [sourceId, targetId]));
        await this.participants.intelligenceParticipant.restoreProfiles(scope, projectId, bundle.generationProfiles);
        const restoredCases = await this.catalog.restoreCases(projectId, bundle.testCases, preparation.folderIds, preparation.tagIds, scope);
        const testCaseMap = new Map(restoredCases.map(({ sourceId, targetId }) => [sourceId, targetId]));

        const { runIds, itemIds } = await this.participants.executionParticipant.restoreRuns(scope, {
          projectId, projectGithubRepoOwner: project.githubRepoOwner ?? null,
          testSuiteId: preparation.testSuiteId, testRuns: bundle.testRuns,
          testCaseIds: testCaseMap, folderIds: folderMap, files: bundle.files, uploadedKeys, warnings,
        });
        await this.participants.executionParticipant.restoreDashboard(scope, {
          projectId, dashboard: bundle.projectDashboard, folderIds: folderMap, tagIds: tagMap,
          runIds, warnings, actorUserId,
        });
        await this.participants.executionParticipant.restoreReporting(scope, projectId,
          bundle.automationReportingTestRunIds, runIds, warnings);
        const restoredKnowledge = await this.participants.intelligenceParticipant.restoreKnowledge(scope, projectId,
          bundle.knowledgeDocuments, bundle.files, uploadedKeys, warnings);

        const userEmails = [...new Set([
          ...bundle.members.map(item => item.userEmail),
          ...bundle.aiChatSessions.map(item => item.userEmail),
          ...bundle.aiChatFeedback.map(item => item.userEmail),
          ...bundle.auditLogs.map(item => item.actorEmail),
        ].filter(Boolean))];
        const users = await this.identity.restoreMembers(projectId, bundle.members, userEmails, scope);
        const usersByEmail = new Map(users.map(item => [item.email.toLowerCase(), item]));
        await this.participants.intelligenceParticipant.restoreChat(scope, projectId,
          bundle.aiChatSessions, bundle.aiChatFeedback, usersByEmail);

        for (const item of bundle.auditLogs) {
          if (item.entityType === 'ProjectDashboard') continue;
          const actor = item.actorEmail ? usersByEmail.get(String(item.actorEmail).toLowerCase()) : null;
          await this.auditLedger.insertRestored(scope, {
            entityType: item.entityType,
            entityId: this.mapAuditEntityId(item.entityType, item.entityId, folderMap, testCaseMap, runIds, itemIds),
            projectId, action: item.action, actorId: actor?.id ?? null,
            actorSub: item.actorSub ?? null, diff: item.diff ?? {},
          });
        }
        return restoredKnowledge;
      });

    } catch (error) {
      await Promise.all(uploadedKeys.map(key => this.storage.delete(key).catch(() => undefined)));
      throw error;
    }
    await this.participants.intelligenceParticipant.afterRestore(projectId, restoredKnowledge);
    return { projectId, projectName: project.name, restoredAt: new Date().toISOString(), warnings,
      skippedMemberEmails: validation.unmatchedMemberEmails, skippedChatUserEmails: validation.unmatchedChatUserEmails };
  }

  private mapAuditEntityId(type: string, id: number, folders: Map<number, number>, cases: Map<number, number>, runs: Map<number, number>, items: Map<number, number>) {
    if (type === 'Folder') return folders.get(id) ?? id;
    if (type === 'TestCase') return cases.get(id) ?? id;
    if (type === 'TestRun') return runs.get(id) ?? id;
    if (type === 'TestRunItem') return items.get(id) ?? id;
    return id;
  }
}
