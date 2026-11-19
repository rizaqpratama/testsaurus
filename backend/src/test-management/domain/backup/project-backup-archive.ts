import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import type { ProjectBackupManifest } from '@testsaurus/shared';
import { createHash } from 'crypto';
import { DataSource } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { IdentityDirectoryFacade } from '../../../identity/public/identity-directory.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogBackupFacade } from '../../public/catalog-backup.facade';
import { CatalogBackupCase, CatalogBackupFolder, CatalogBackupTag, CatalogProjectRestoreSettings } from '../../public/catalog-backup.types';
import { ProjectBackupParticipants, BackupRow } from '../../public/project-backup-participants';
import { requireBackupProject } from './project-backup-project';
import JSZip = require('jszip');

export const SCHEMA_VERSION = 1;
const APP_VERSION = '0.2.0';

export type BackupBundle = {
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

/**
 * The backup archive format, shared by every operation that writes or reads one:
 * the ZIP layout, the manifest, the repeatable-read snapshot of every participant's
 * rows, and the section files. Each participant owns the export of its own data.
 */
@Injectable()
export class ProjectBackupArchive {
  private readonly logger = new Logger('ProjectBackupsService');

  constructor(
    private readonly auditLedger: IdentityAuditFacade,
    private readonly catalog: CatalogBackupFacade,
    private readonly identity: IdentityDirectoryFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly dataSource: DataSource,
    private readonly participants: ProjectBackupParticipants,
  ) {}

  async buildZip(projectId: number): Promise<{ buffer: Buffer; checksum: string }> {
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

  async loadBundle(buffer: Buffer): Promise<BackupBundle> {
    // A corrupt upload is the caller's problem, not a server fault.
    const zip = await JSZip.loadAsync(buffer).catch(() => {
      throw new BadRequestException('Backup file is not a valid ZIP archive');
    });
    const read = async <T>(path: string): Promise<T> => {
      const file = zip.file(path);
      if (!file) throw new BadRequestException(`Backup ZIP is missing ${path}`);
      try {
        return JSON.parse(await file.async('string')) as T;
      } catch {
        throw new BadRequestException(`Backup ZIP has unreadable ${path}`);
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

  private async readBackupRows(projectId: number) {
    return this.readSnapshot(async () => {
      const project = await requireBackupProject(this.catalog, this.transactions, projectId);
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
}
