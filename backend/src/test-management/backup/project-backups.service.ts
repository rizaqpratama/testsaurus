import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ProjectBackupManifest, ProjectBackupRecord, ProjectBackupRestoreResult, ProjectBackupValidationResult } from '@testsaurus/shared';
import { createHash, randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../identity/public/identity-audit.facade';
import { IdentityDirectoryFacade } from '../../identity/public/identity-directory.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { StorageService } from '../../platform/public/storage.service';
import { ProjectBackup } from '../domain/project-backup.entity';
import { CatalogBackupFacade } from '../public/catalog-backup.facade';
import { CatalogBackupCase, CatalogBackupFolder, CatalogBackupTag, CatalogProjectRestoreSettings } from '../public/catalog-backup.types';
import { ProjectBackupParticipants, BackupRow } from '../public/project-backup-participants';
import JSZip = require('jszip');

const SCHEMA_VERSION = 1;
const APP_VERSION = '0.2.0';

type BackupBundle = {
  manifest: ProjectBackupManifest;
  project: CatalogProjectRestoreSettings;
  folders: CatalogBackupFolder[];
  tags: CatalogBackupTag[];
  generationProfiles: Record<string, any>[];
  testCases: CatalogBackupCase[];
  testRuns: Record<string, any>[];
  knowledgeDocuments: Record<string, any>[];
  aiChatSessions: Record<string, any>[];
  aiChatFeedback: Record<string, any>[];
  auditLogs: Record<string, any>[];
  members: Record<string, any>[];
  automationReportingTestRunIds: number[];
  projectDashboard: BackupRow | null;
  files: Map<string, Buffer>;
};

@Injectable()
export class ProjectBackupsService {
  private readonly logger = new Logger(ProjectBackupsService.name);

  constructor(
    @InjectRepository(ProjectBackup) private readonly backupRepo: Repository<ProjectBackup>,
    private readonly auditLedger: IdentityAuditFacade,
    private readonly catalog: CatalogBackupFacade,
    private readonly identity: IdentityDirectoryFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly participants: ProjectBackupParticipants,
  ) {}

  async list(projectId: number): Promise<ProjectBackupRecord[]> {
    await this.getProject(projectId);
    return this.backupRepo.find({ where: { projectId }, order: { createdAt: 'DESC' } });
  }

  async createBackup(projectId: number, trigger: 'manual' | 'scheduled'): Promise<ProjectBackupRecord> {
    this.logger.log(`Backup start: projectId=${projectId}, trigger=${trigger}`);
    const project = await this.getProject(projectId);
    const record = await this.backupRepo.save(this.backupRepo.create({
      projectId,
      trigger,
      status: 'pending',
      filename: `${project.slug}-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`,
      storageKey: null,
      sizeBytes: null,
      checksumSha256: null,
      startedAt: new Date(),
      completedAt: null,
      errorSummary: null,
    }));
    this.logger.log(`Backup record created: backupId=${record.id}, projectId=${projectId}`);
    try {
      this.logger.log(`Backup zip build start: backupId=${record.id}`);
      const { buffer, checksum } = await this.buildZip(projectId);
      this.logger.log(
        `Backup zip build complete: backupId=${record.id}, sizeBytes=${buffer.length}, checksumPrefix=${checksum.slice(0, 12)}`,
      );
      const storageKey = `project-backups/${projectId}/${randomUUID()}.zip`;
      this.logger.log(`Backup upload start: backupId=${record.id}, storageKey=${storageKey}`);
      await this.storage.upload(buffer, storageKey, 'application/zip');
      this.logger.log(`Backup upload complete: backupId=${record.id}, storageKey=${storageKey}`);
      Object.assign(record, {
        status: 'completed',
        storageKey,
        sizeBytes: buffer.length,
        checksumSha256: checksum,
        completedAt: new Date(),
        errorSummary: null,
      });
      const saved = await this.backupRepo.save(record);
      this.logger.log(`Backup status saved: backupId=${saved.id}, status=${saved.status}`);
      if (trigger === 'scheduled') {
        this.logger.log(`Scheduled backup cleanup start: projectId=${projectId}`);
        await this.cleanupScheduledBackups(projectId);
        this.logger.log(`Scheduled backup cleanup complete: projectId=${projectId}`);
      }
      this.logger.log(`Backup success: backupId=${saved.id}, projectId=${projectId}`);
      return saved;
    } catch (error: any) {
      Object.assign(record, {
        status: 'failed',
        completedAt: new Date(),
        errorSummary: error?.message ?? 'Backup failed',
      });
      await this.backupRepo.save(record);
      this.logger.error(
        `Backup failed: projectId=${projectId}, backupId=${record.id}, trigger=${trigger}, message=${error?.message ?? error}`,
        error?.stack,
      );
      throw error;
    }
  }

  async getDownload(projectId: number, backupId: number) {
    const backup = await this.backupRepo.findOne({ where: { id: backupId, projectId } });
    if (!backup?.storageKey || backup.status !== 'completed') {
      throw new NotFoundException(`Backup #${backupId} not found`);
    }
    const { body, contentLength } = await this.storage.getObjectStream(backup.storageKey);
    return { backup, stream: body, contentLength };
  }

  async remove(projectId: number, backupId: number): Promise<{ deleted: true }> {
    const backup = await this.backupRepo.findOne({ where: { id: backupId, projectId } });
    if (!backup) {
      throw new NotFoundException(`Backup #${backupId} not found`);
    }
    if (backup.storageKey) {
      await this.storage.delete(backup.storageKey).catch((error: any) => {
        this.logger.warn(
          `Backup storage cleanup warning: backupId=${backupId}, key=${backup.storageKey}, message=${error?.message ?? error}`,
        );
      });
    }
    await this.backupRepo.remove(backup);
    this.logger.log(`Backup deleted: projectId=${projectId}, backupId=${backupId}`);
    return { deleted: true };
  }

  async validateRestore(projectId: number, buffer: Buffer): Promise<ProjectBackupValidationResult> {
    await this.getProject(projectId);
    return this.buildValidation(projectId, await this.loadBundle(buffer));
  }

  async restore(projectId: number, buffer: Buffer, actorUserId: number | null = null): Promise<ProjectBackupRestoreResult> {
    const project = await this.getProject(projectId);
    const bundle = await this.loadBundle(buffer);
    const validation = await this.buildValidation(projectId, bundle);
    if (!validation.canRestore) throw new BadRequestException('Backup cannot be restored until validation issues are resolved');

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

  private async buildZip(projectId: number) {
    this.logger.log(`Build zip start: projectId=${projectId}`);
    const bundle = await this.collectBundle(projectId);
    const zip = new JSZip();
    const write = (path: string, value: unknown) => zip.file(path, JSON.stringify(value, null, 2));
    write('manifest.json', bundle.manifest);
    write('data/project.json', bundle.project);
    write('data/folders.json', bundle.folders);
    write('data/tags.json', bundle.tags);
    write('data/generation-profiles.json', bundle.generationProfiles);
    write('data/test-cases.json', bundle.testCases);
    write('data/test-runs.json', bundle.testRuns);
    write('data/knowledge-documents.json', bundle.knowledgeDocuments);
    write('data/ai-chat-sessions.json', bundle.aiChatSessions);
    write('data/ai-chat-feedback.json', bundle.aiChatFeedback);
    write('data/audit-logs.json', bundle.auditLogs);
    write('data/project-members.json', bundle.members);
    write('data/automation-reporting.json', bundle.automationReportingTestRunIds);
    write('data/project-dashboard.json', bundle.projectDashboard);
    for (const [path, file] of bundle.files.entries()) zip.file(path, file);
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const checksum = createHash('sha256').update(buffer).digest('hex');
    this.logger.log(
      `Build zip complete: projectId=${projectId}, sections={folders:${bundle.folders.length},tags:${bundle.tags.length},testCases:${bundle.testCases.length},testRuns:${bundle.testRuns.length},knowledgeDocuments:${bundle.knowledgeDocuments.length}}, fileCount=${bundle.files.size}, zipBytes=${buffer.length}`,
    );
    return { buffer, checksum };
  }

  private async readBackupRows(projectId: number) {
    return this.readSnapshot(async () => {
      const project = await this.getProject(projectId);
      const scope = this.transactions.current();
      if (!scope) throw new Error('Backup read requires an active transaction scope');
      const catalog = await this.catalog.exportCatalog(projectId, scope);
      const execution = await this.participants.executionParticipant.exportProject(scope, projectId);
      const intelligence = await this.participants.intelligenceParticipant.exportProject(scope, projectId);
      const logs = await this.auditLedger.exportProject(scope, projectId);
      const members = await this.identity.exportMembers(projectId, scope);
      const userIds = [...new Set([
        ...members.map(item => item.userId),
        ...intelligence.sessions.map(item => item.userId),
        ...intelligence.feedback.map(item => item.userId),
        ...logs.map(item => item.actorId).filter(Boolean),
      ])];
      const users = await this.identity.usersByIds(userIds, scope);
      return { project, catalog, execution, intelligence, logs, members,
        usersById: new Map(users.map(item => [item.id, item])) };
    });
  }

  private async readSnapshot<T>(read: () => Promise<T>): Promise<T> {
    const current = this.transactions.current();
    if (current) return this.transactions.within(current, read);
    return this.dataSource.transaction('REPEATABLE READ', () => {
      const scope = this.transactions.current();
      if (!scope) throw new Error('Backup read requires an active transaction scope');
      return this.transactions.within(scope, read);
    });
  }

  private async collectBundle(projectId: number): Promise<BackupBundle> {
    this.logger.log(`Collect bundle start: projectId=${projectId}`);
    const { project, catalog, execution, intelligence, logs, members, usersById } = await this.readBackupRows(projectId);
    const { folders, tags, testCases } = catalog;
    const knowledgeFiles = await this.participants.intelligenceParticipant.attachFiles(intelligence.knowledgeDocuments);
    const artifactFiles = await this.participants.executionParticipant.attachFiles(execution.testRuns);
    const files = new Map([...knowledgeFiles, ...artifactFiles]);
    const manifestFiles: ProjectBackupManifest['files'] = [...files].map(([path, buffer]) => ({
      path, size: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex'),
    }));
    const bundle: BackupBundle = {
      manifest: {
        schemaVersion: SCHEMA_VERSION, appVersion: APP_VERSION, createdAt: new Date().toISOString(),
        sourceProject: { id: project.id, name: project.name, slug: project.slug },
        sections: {
          folders: folders.length, tags: tags.length, generationProfiles: intelligence.profiles.length,
          testCases: testCases.length, testRuns: execution.testRuns.length,
          knowledgeDocuments: intelligence.knowledgeDocuments.length,
          aiChatSessions: intelligence.sessions.length, aiChatFeedback: intelligence.feedback.length,
          auditLogs: logs.length, members: members.length,
        }, files: manifestFiles,
      },
      project: { id: project.id, name: project.name, slug: project.slug, description: project.description,
        color: project.color, tcPrefix: project.tcPrefix, nextRefNumber: project.nextRefNumber },
      folders, tags, generationProfiles: intelligence.profiles, testCases,
      testRuns: execution.testRuns, knowledgeDocuments: intelligence.knowledgeDocuments,
      aiChatSessions: intelligence.sessions.map(item => ({ ...item,
        userEmail: usersById.get(item.userId)?.email ?? null, userId: undefined })),
      aiChatFeedback: intelligence.feedback.map(item => ({ ...item,
        userEmail: usersById.get(item.userId)?.email ?? null, userId: undefined })),
      auditLogs: logs.map(item => ({ id: item.id, entityType: item.entityType, entityId: item.entityId,
        action: item.action, actorEmail: item.actorId ? usersById.get(item.actorId)?.email ?? null : null,
        actorSub: item.actorSub, diff: item.diff })),
      members: members.map(item => ({ id: item.id, userEmail: item.userEmail,
        userName: item.userName, roleNames: item.roleNames })),
      automationReportingTestRunIds: execution.reportingTestRunIds,
      projectDashboard: execution.dashboard, files,
    };
    this.logger.log(`Collect bundle complete: projectId=${projectId}, folders=${folders.length}, tags=${tags.length}, profiles=${bundle.generationProfiles.length}, testCases=${testCases.length}, testRuns=${bundle.testRuns.length}, docs=${bundle.knowledgeDocuments.length}, sessions=${bundle.aiChatSessions.length}, feedback=${bundle.aiChatFeedback.length}, auditLogs=${bundle.auditLogs.length}, members=${bundle.members.length}, fileCount=${files.size}`);
    return bundle;
  }

  private async loadBundle(buffer: Buffer): Promise<BackupBundle> {
    const zip = await JSZip.loadAsync(buffer).catch(() => {
      throw new BadRequestException('Backup file is not a valid ZIP archive');
    });
    const read = async <T>(path: string): Promise<T> => {
      const file = zip.file(path);
      if (!file) throw new BadRequestException(`Backup ZIP is missing ${path}`);
      try {
        return JSON.parse(await file.async('string')) as T;
      } catch {
        throw new BadRequestException(`Backup ZIP contains unreadable ${path}`);
      }
    };
    const manifest = await read<ProjectBackupManifest>('manifest.json');
    if (manifest.schemaVersion !== SCHEMA_VERSION) throw new BadRequestException(`Unsupported backup schema version: ${manifest.schemaVersion}`);
    const files = new Map<string, Buffer>();
    for (const item of manifest.files ?? []) {
      const file = zip.file(item.path);
      if (file) files.set(item.path, await file.async('nodebuffer'));
    }
    return {
      manifest,
      project: await read('data/project.json'),
      folders: await read('data/folders.json'),
      tags: await read('data/tags.json'),
      generationProfiles: await read('data/generation-profiles.json'),
      testCases: await read('data/test-cases.json'),
      testRuns: await read('data/test-runs.json'),
      knowledgeDocuments: await read('data/knowledge-documents.json'),
      aiChatSessions: await read('data/ai-chat-sessions.json'),
      aiChatFeedback: await read('data/ai-chat-feedback.json'),
      auditLogs: await read('data/audit-logs.json'),
      members: await read('data/project-members.json'),
      automationReportingTestRunIds: zip.file('data/automation-reporting.json') ? await read('data/automation-reporting.json') : [],
      projectDashboard: zip.file('data/project-dashboard.json') ? await read('data/project-dashboard.json') : null,
      files,
    };
  }

  private async buildValidation(projectId: number, bundle: BackupBundle): Promise<ProjectBackupValidationResult> {
    const project = await this.getProject(projectId);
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



  private mapAuditEntityId(type: string, id: number, folders: Map<number, number>, cases: Map<number, number>, runs: Map<number, number>, items: Map<number, number>) {
    if (type === 'Folder') return folders.get(id) ?? id;
    if (type === 'TestCase') return cases.get(id) ?? id;
    if (type === 'TestRun') return runs.get(id) ?? id;
    if (type === 'TestRunItem') return items.get(id) ?? id;
    return id;
  }

  private async cleanupScheduledBackups(projectId: number) {
    const count = this.getNumber('BACKUP_RETENTION_COUNT', 10);
    const days = this.getNumber('BACKUP_RETENTION_DAYS', 30);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const rows = await this.backupRepo.find({ where: { projectId, trigger: 'scheduled', status: 'completed' }, order: { completedAt: 'DESC' } });
    for (const [index, row] of rows.entries()) {
      if (index < count && (row.completedAt?.getTime() ?? Date.now()) >= cutoff) continue;
      if (row.storageKey) await this.storage.delete(row.storageKey).catch(() => undefined);
      await this.backupRepo.remove(row);
    }
  }

  private async getProject(projectId: number) {
    const project = await this.catalog.project(projectId, this.transactions.current());
    if (!project) throw new NotFoundException(`Project #${projectId} not found`);
    return project;
  }

  private safeName(value: string) {
    return value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'file';
  }

  private getNumber(name: string, fallback: number) {
    const parsed = Number(process.env[name]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}
