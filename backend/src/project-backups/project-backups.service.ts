import { TestRunReportsService } from '../test-run-reports/test-run-reports.service';
import { WidgetRegistry } from '../dashboards/widget.registry';
import { Dashboard } from '../dashboards/dashboard.entity';
import { DashboardBackup, restoreDashboardBackup } from '../dashboards/dashboard-backup';
import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import JSZip = require('jszip');
import { extname } from 'path';
import { DataSource, In, Repository } from 'typeorm';
import type {
  ProjectBackupManifest,
  ProjectBackupRecord,
  ProjectBackupRestoreResult,
  ProjectBackupValidationResult,
} from '@testsaurus/shared';
import { ProjectBackup } from './project-backup.entity';
import { Project } from '../projects/project.entity';
import { Folder } from '../folders/folder.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { Tag } from '../tags/tag.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunAutomationConfig } from '../test-runs/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../test-runs/test-run-configured-test-case.entity';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { KnowledgeDocument } from '../product-knowledge/knowledge-document.entity';
import { AiChatSession } from '../ai-chat/ai-chat-session.entity';
import { AiChatMessage } from '../ai-chat/ai-chat-message.entity';
import { AiChatFeedback } from '../ai-chat/ai-chat-feedback.entity';
import { AuditLog } from '../audit-log/audit-log.entity';
import { ProjectMember } from '../users/project-member.entity';
import { User } from '../users/user.entity';
import { Role } from '../roles/role.entity';
import { GenerationProfile } from '../generation-profiles/generation-profile.entity';
import { StorageService } from '../storage/storage.service';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { normalizeNameLoose } from '../common/normalize-name';
import { ProjectDashboardAutomationTestRun } from '../automation-reporting/project-dashboard-automation-test-run.entity';
import { ProjectAutomationReportingSettings } from '../automation-reporting/project-automation-reporting-settings.entity';

const SCHEMA_VERSION = 1;
const APP_VERSION = '0.2.0';

type BackupBundle = {
  manifest: ProjectBackupManifest;
  project: Record<string, any>;
  folders: Record<string, any>[];
  tags: Record<string, any>[];
  generationProfiles: Record<string, any>[];
  testCases: Record<string, any>[];
  testRuns: Record<string, any>[];
  knowledgeDocuments: Record<string, any>[];
  aiChatSessions: Record<string, any>[];
  aiChatFeedback: Record<string, any>[];
  auditLogs: Record<string, any>[];
  members: Record<string, any>[];
  automationReportingTestRunIds: number[];
  projectDashboard: DashboardBackup | null;
  files: Map<string, Buffer>;
};

@Injectable()
export class ProjectBackupsService {
  private readonly logger = new Logger(ProjectBackupsService.name);

  constructor(
    @InjectRepository(ProjectBackup) private readonly backupRepo: Repository<ProjectBackup>,
    @InjectRepository(Project) private readonly projectRepo: Repository<Project>,
    @InjectRepository(Folder) private readonly folderRepo: Repository<Folder>,
    @InjectRepository(TestCase) private readonly testCaseRepo: Repository<TestCase>,
    @InjectRepository(Tag) private readonly tagRepo: Repository<Tag>,
    @InjectRepository(TestRun) private readonly testRunRepo: Repository<TestRun>,
    @InjectRepository(KnowledgeDocument) private readonly knowledgeDocRepo: Repository<KnowledgeDocument>,
    @InjectRepository(AiChatSession) private readonly sessionRepo: Repository<AiChatSession>,
    @InjectRepository(AiChatFeedback) private readonly feedbackRepo: Repository<AiChatFeedback>,
    @InjectRepository(AuditLog) private readonly auditLogRepo: Repository<AuditLog>,
    @InjectRepository(ProjectMember) private readonly memberRepo: Repository<ProjectMember>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(GenerationProfile) private readonly profileRepo: Repository<GenerationProfile>,
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly knowledgeService: ProductKnowledgeService,
    private readonly embeddingService: EmbeddingService,
    private readonly widgetRegistry: WidgetRegistry,
    @Optional() private readonly reports?: TestRunReportsService,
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
    if (!validation.canRestore) {
      throw new BadRequestException('Backup cannot be restored until validation issues are resolved');
    }

    const uploadedKeys: string[] = [];
    const restoredKnowledge: Array<{ id: number; content: string }> = [];
    const warnings = [...validation.warnings];

    try {
      await this.dataSource.transaction(async (em) => {
        await em.getRepository(Project).update(projectId, {
          name: bundle.project.name,
          slug: bundle.project.slug,
          description: bundle.project.description,
          color: bundle.project.color,
          tcPrefix: bundle.project.tcPrefix,
          nextRefNumber: bundle.project.nextRefNumber,
        });
        await this.deleteProjectData(em, projectId);

        // Backups carry no test suite information, but folders require one — attach
        // every restored folder to the target project's default suite.
        const testSuiteId = await this.resolveDefaultTestSuiteId(em, projectId);

        const folderMap = new Map<number, number>();
        for (const item of bundle.folders) {
          const inserted = await em.insert(Folder, {
            // Restores insert straight past the services, so the trim that
            // create/update apply has to be repeated here or an older bundle
            // reintroduces whitespace. Loose variant: a bundle is stored data,
            // not user input, and one blank name must not fail a whole restore.
            name: normalizeNameLoose(item.name), description: item.description, background: item.background,
            projectId, testSuiteId, parentId: item.parentId ? folderMap.get(item.parentId) ?? null : null, position: item.position,
          });
          folderMap.set(item.id, Number(inserted.identifiers[0].id));
        }

        const tagMap = new Map<number, number>();
        for (const item of bundle.tags) {
          const inserted = await em.insert(Tag, { name: item.name, projectId, color: item.color });
          tagMap.set(item.id, Number(inserted.identifiers[0].id));
        }

        for (const item of bundle.generationProfiles) {
          await em.insert(GenerationProfile, { projectId, name: item.name, description: item.description, content: item.content });
        }

        const testCaseMap = new Map<number, number>();
        for (const item of bundle.testCases) {
          const inserted = await em.insert(TestCase, {
            refId: item.refId, title: normalizeNameLoose(item.title), content: item.content, description: item.description ?? null, folderId: item.folderId ? folderMap.get(item.folderId) ?? null : null,
            // Bundles from before the sequence column restore as 0 and fall
            // back to the id tiebreak, i.e. creation order.
            projectId, status: item.status, priority: item.priority, isEmbedded: !!item.isEmbedded, sequence: item.sequence ?? 0,
          });
          const newId = Number(inserted.identifiers[0].id);
          testCaseMap.set(item.id, newId);
          for (const meta of item.metadata ?? []) {
            await em.query(`INSERT INTO test_case_metadata ("testCaseId", key, value) VALUES ($1, $2, $3)`, [newId, meta.key, meta.value]);
          }
          for (const oldTagId of item.tagIds ?? []) {
            const newTagId = tagMap.get(oldTagId);
            if (newTagId) await em.query(`INSERT INTO test_case_tags ("testCaseId", "tagId") VALUES ($1, $2)`, [newId, newTagId]);
          }
        }

        const runMap = new Map<number, number>();
        const runItemMap = new Map<number, number>();
        for (const run of bundle.testRuns) {
          const backedUpAutomation = run.executionMode === 'automated' ? run.automationConfiguration : null;
          const workflowWhere = backedUpAutomation
            ? [
                backedUpAutomation.workflowFile
                  ? { suiteId: testSuiteId, workflowFile: backedUpAutomation.workflowFile }
                  : null,
                backedUpAutomation.workflowName
                  ? { suiteId: testSuiteId, name: backedUpAutomation.workflowName }
                  : null,
              ].filter(Boolean)
            : [];
          const targetWorkflow = workflowWhere.length
            ? await em.getRepository(TestSuiteWorkflow).findOne({
                where: workflowWhere,
                order: { isDefault: 'DESC' },
              })
            : null;
          const executionMode = backedUpAutomation && targetWorkflow ? 'automated' : 'manual';
          if (backedUpAutomation && !targetWorkflow) {
            warnings.push(`Restored test run "${run.name}" as manual because its GitHub workflow is not configured in the target suite.`);
          }
          const runInserted = await em.insert(TestRun, {
            name: run.name,
            description: run.description,
            status: run.status,
            projectId,
            executionMode,
            testSuiteId: executionMode === 'automated' ? testSuiteId : null,
            testSuiteWorkflowId: targetWorkflow?.id ?? null,
            scope: run.scope ?? 'full',
            scopeFilter: run.scopeFilter ?? null,
            branch: executionMode === 'automated' ? backedUpAutomation.branch : null,
            commit: executionMode === 'automated' ? backedUpAutomation.commit : null,
          });
          const newRunId = Number(runInserted.identifiers[0].id);
          runMap.set(run.id, newRunId);
          const executionInserted = await em.insert(TestRunExecution, {
            testRunId: newRunId,
            executionIndex: 1,
            status: run.status,
            trigger: executionMode === 'automated' ? (run.currentExecution?.trigger ?? 'legacy') : 'manual',
            branch: executionMode === 'automated' ? (run.currentExecution?.branch ?? backedUpAutomation.branch) : null,
            commit: executionMode === 'automated' ? (run.currentExecution?.commit ?? backedUpAutomation.commit) : null,
            configurationVersion: executionMode === 'automated' ? (run.currentExecution?.configurationVersion ?? backedUpAutomation.version ?? 1) : null,
            testSuiteWorkflowId: targetWorkflow?.id ?? null,
            workflowName: executionMode === 'automated' ? (run.currentExecution?.workflowName ?? targetWorkflow?.name) : null,
            githubRepoOwner: executionMode === 'automated' ? (run.currentExecution?.githubRepoOwner ?? project.githubRepoOwner ?? null) : null,
            githubRepoName: executionMode === 'automated' ? (run.currentExecution?.githubRepoName ?? targetWorkflow?.githubRepoName ?? null) : null,
            githubWorkflowFile: executionMode === 'automated' ? (run.currentExecution?.githubWorkflowFile ?? targetWorkflow?.workflowFile ?? null) : null,
          });
          const newExecutionId = Number(executionInserted.identifiers[0].id);
          await em.update(TestRun, newRunId, { currentExecutionId: newExecutionId });
          if (executionMode === 'automated') {
            await em.insert(TestRunAutomationConfig, {
              testRunId: newRunId,
              testSuiteWorkflowId: targetWorkflow!.id,
              branch: backedUpAutomation.branch,
              commit: backedUpAutomation.commit ?? null,
              version: backedUpAutomation.version ?? 1,
            });
            const configuredIds = (backedUpAutomation.testCaseIds ?? [])
              .map((oldId: number) => testCaseMap.get(oldId))
              .filter((id: number | undefined): id is number => id !== undefined);
            if (configuredIds.length) {
              await em.insert(TestRunConfiguredTestCase, configuredIds.map((testCaseId: number) => ({
                testRunId: newRunId,
                testCaseId,
              })));
            }
          }
          const orderedItems = [...(run.items ?? [])].sort(
            (a, b) => Number(a.parentOutlineId != null) - Number(b.parentOutlineId != null),
          );
          for (const item of orderedItems) {
            const caseId = testCaseMap.get(item.testCaseId);
            if (!caseId) continue;
            const restoredParentId = item.parentOutlineId == null ? null : runItemMap.get(item.parentOutlineId);
            if (item.parentOutlineId != null && restoredParentId == null) {
              warnings.push(`Skipped outline row ${item.tcRefId ?? item.id} because its parent could not be restored.`);
              continue;
            }
            const itemInserted = await em.insert(TestRunItem, {
              testRunId: newRunId, testRunExecutionId: newExecutionId, testCaseId: caseId, executionStatus: item.executionStatus, assignedTo: item.assignedTo,
              notes: item.notes, stepStatuses: item.stepStatuses,
              parentOutlineId: restoredParentId,
              outlineIdx: item.outlineIdx ?? null,
              tcRefId: item.tcRefId ?? null,
              snapshotTitle: item.snapshotTitle ?? null,
              snapshotSteps: item.snapshotSteps ?? null,
              snapshotStepsList: item.snapshotStepsList ?? null,
              snapshotTags: item.snapshotTags ?? null,
              snapshotFolderId: item.snapshotFolderId == null ? null : (folderMap.get(item.snapshotFolderId) ?? null),
              jiraTicketId: item.jiraTicketId,
              jiraCommentId: item.jiraCommentId, jiraPostedAt: item.jiraPostedAt ? new Date(item.jiraPostedAt) : null,
            });
            const newItemId = Number(itemInserted.identifiers[0].id);
            runItemMap.set(item.id, newItemId);
            for (const artifact of item.artifacts ?? []) {
              const artifactBuffer = artifact.filePath ? bundle.files.get(artifact.filePath) : null;
              if (!artifactBuffer) { warnings.push(`Skipped artifact ${artifact.originalName} because its file is missing.`); continue; }
              const storageKey = `uploads/${randomUUID()}${extname(artifact.originalName || artifact.filePath || '')}`;
              await this.storage.upload(artifactBuffer, storageKey, artifact.mimeType || 'application/octet-stream');
              uploadedKeys.push(storageKey);
              await em.insert(TestRunArtifact, {
                testRunItemId: newItemId, originalName: artifact.originalName, storedName: storageKey,
                mimeType: artifact.mimeType, size: artifact.size, stepIndex: artifact.stepIndex,
              });
            }
          }
        }

        await em.delete(Dashboard, { projectId, kind: 'project_default' });
        const restoredDashboard = restoreDashboardBackup(bundle.projectDashboard, { folders: folderMap, tags: tagMap, runs: runMap }, warnings, this.widgetRegistry.starterWidgets());
        const restoredDefault = await em.save(Dashboard, em.create(Dashboard, { ...restoredDashboard, projectId, ownerUserId: null, kind: 'project_default', revision: 1 }));
        await em.save(AuditLog, em.create(AuditLog, { entityType: 'ProjectDashboard', entityId: restoredDefault.id, projectId, action: 'created', actorId: actorUserId, actorSub: null, diff: { restoredFromBackup: true } }));

        const restoredSelectionIds = bundle.automationReportingTestRunIds
          .map((oldId) => runMap.get(oldId))
          .filter((id): id is number => id !== undefined);
        if (restoredSelectionIds.length) {
          const automatedRuns = await em.getRepository(TestRun).find({ where: { id: In(restoredSelectionIds), projectId, executionMode: 'automated' } });
          await em.insert(ProjectDashboardAutomationTestRun, automatedRuns.map((run) => ({ projectId, testRunId: run.id })));
          await em.save(ProjectAutomationReportingSettings, { projectId });
          if (automatedRuns.length !== restoredSelectionIds.length) warnings.push('Some automation reporting selections were skipped because their workflows could not be restored.');
        }

        for (const item of bundle.knowledgeDocuments) {
          let storedFileKey: string | null = null;
          if (item.filePath) {
            const fileBuffer = bundle.files.get(item.filePath);
            if (!fileBuffer) warnings.push(`Skipped file payload for knowledge document ${item.name}.`);
            else {
              storedFileKey = `knowledge/${randomUUID()}${extname(item.sourceUrl || item.filePath)}`;
              await this.storage.upload(fileBuffer, storedFileKey, item.mimeType || 'application/octet-stream');
              uploadedKeys.push(storedFileKey);
            }
          }
          const inserted = await em.insert(KnowledgeDocument, {
            projectId, name: item.name, description: item.description, sourceType: item.sourceType,
            sourceUrl: item.sourceUrl, storedFileKey, contentLength: 0, chunkCount: 0, indexedAt: null,
          });
          restoredKnowledge.push({ id: Number(inserted.identifiers[0].id), content: item.content ?? '' });
        }

        const userEmails = [...new Set([
          ...bundle.members.map((item) => item.userEmail),
          ...bundle.aiChatSessions.map((item) => item.userEmail),
          ...bundle.aiChatFeedback.map((item) => item.userEmail),
          ...bundle.auditLogs.map((item) => item.actorEmail),
        ].filter(Boolean))];
        const users = await em.getRepository(User).find({ where: { email: In(userEmails) } });
        const usersByEmail = new Map(users.map((item) => [item.email.toLowerCase(), item]));
        const roles = await em.getRepository(Role).find();
        const rolesByName = new Map(roles.map((item) => [item.name, item]));

        for (const item of bundle.members) {
          const user = item.userEmail ? usersByEmail.get(String(item.userEmail).toLowerCase()) : null;
          if (!user) continue;
          const inserted = await em.insert(ProjectMember, { projectId, userId: user.id });
          const memberId = Number(inserted.identifiers[0].id);
          for (const roleName of item.roleNames ?? []) {
            const role = rolesByName.get(roleName);
            if (role) await em.query(`INSERT INTO project_member_roles ("projectMemberId", "roleId") VALUES ($1, $2)`, [memberId, role.id]);
          }
        }

        const sessionMap = new Map<number, number>();
        const messageMap = new Map<number, number>();
        for (const item of bundle.aiChatSessions) {
          const user = item.userEmail ? usersByEmail.get(String(item.userEmail).toLowerCase()) : null;
          if (!user) continue;
          const inserted = await em.insert(AiChatSession, { projectId, userId: user.id, title: item.title });
          const newSessionId = Number(inserted.identifiers[0].id);
          sessionMap.set(item.id, newSessionId);
          for (const message of item.messages ?? []) {
            const msg = await em.insert(AiChatMessage, {
              sessionId: newSessionId, role: message.role, content: message.content,
              references: message.references, knowledgeReferences: message.knowledgeReferences,
            });
            messageMap.set(message.id, Number(msg.identifiers[0].id));
          }
        }

        for (const item of bundle.aiChatFeedback) {
          const sessionId = sessionMap.get(item.sessionId);
          const user = item.userEmail ? usersByEmail.get(String(item.userEmail).toLowerCase()) : null;
          if (!sessionId || !user) continue;
          await em.insert(AiChatFeedback, {
            messageId: item.messageId ? messageMap.get(item.messageId) ?? null : null,
            sessionId, projectId, userId: user.id, rating: item.rating, payload: item.payload,
          });
        }

        for (const item of bundle.auditLogs) {
          // Old default IDs have no historical identity in the restored project.
          if (item.entityType === 'ProjectDashboard') continue;
          const actor = item.actorEmail ? usersByEmail.get(String(item.actorEmail).toLowerCase()) : null;
          await em.insert(AuditLog, {
            entityType: item.entityType,
            entityId: this.mapAuditEntityId(item.entityType, item.entityId, folderMap, testCaseMap, runMap, runItemMap),
            projectId, action: item.action, actorId: actor?.id ?? null, actorSub: item.actorSub ?? null, diff: item.diff ?? {},
          });
        }
      });

      for (const item of restoredKnowledge) await this.knowledgeService.restoreContent(item.id, item.content);
      await this.embeddingService.reembedProject(projectId);
      return {
        projectId,
        projectName: project.name,
        restoredAt: new Date().toISOString(),
        warnings,
        skippedMemberEmails: validation.unmatchedMemberEmails,
        skippedChatUserEmails: validation.unmatchedChatUserEmails,
      };
    } catch (error) {
      await Promise.all(uploadedKeys.map((key) => this.storage.delete(key).catch(() => undefined)));
      throw error;
    }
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

  private async collectBundle(projectId: number): Promise<BackupBundle> {
    this.logger.log(`Collect bundle start: projectId=${projectId}`);
    const project = await this.getProject(projectId);
    const [folders, tags, profiles, testCases, testRuns, docs, sessions, feedback, logs, members, reportingSelections, projectDashboard] = await Promise.all([
      this.folderRepo.find({ where: { projectId }, order: { position: 'ASC', createdAt: 'ASC' } }),
      this.tagRepo.find({ where: { projectId } }),
      this.profileRepo.find({ where: { projectId }, order: { createdAt: 'ASC' } }),
      this.testCaseRepo.find({ where: { projectId }, relations: ['metadata', 'tags'], order: { createdAt: 'ASC' } }),
      this.testRunRepo.find({
        where: { projectId },
        relations: ['items', 'items.artifacts', 'automationConfig', 'automationConfig.workflow', 'configuredTestCases', 'executions'],
        order: { createdAt: 'ASC' },
      }),
      this.knowledgeDocRepo.find({ where: { projectId }, order: { createdAt: 'ASC' } }),
      this.sessionRepo.find({ where: { projectId }, relations: ['messages'], order: { createdAt: 'ASC', messages: { createdAt: 'ASC' } } }),
      this.feedbackRepo.find({ where: { projectId }, order: { createdAt: 'ASC' } }),
      this.auditLogRepo.createQueryBuilder('log').leftJoinAndSelect('log.actor', 'actor').where('log.projectId = :projectId', { projectId }).orderBy('log.createdAt', 'ASC').getMany(),
      this.memberRepo.find({ where: { projectId }, relations: ['user', 'roles'], order: { createdAt: 'ASC' } }),
      this.dataSource.getRepository(ProjectDashboardAutomationTestRun).find({ where: { projectId } }),
      this.dataSource.getRepository(Dashboard).findOne({ where: { projectId, kind: 'project_default' } }),
    ]);

    const files = new Map<string, Buffer>();
    const manifestFiles: ProjectBackupManifest['files'] = [];
    const pushFile = (path: string, buffer: Buffer) => {
      files.set(path, buffer);
      manifestFiles.push({ path, size: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex') });
    };
    const userIds = [...new Set([...members.map((item) => item.userId), ...sessions.map((item) => item.userId), ...feedback.map((item) => item.userId), ...logs.map((item) => item.actorId).filter(Boolean)])];
    const users = await this.userRepo.find({ where: { id: In(userIds) } });
    const usersById = new Map(users.map((item) => [item.id, item]));

    const knowledgeDocuments = [];
    for (const item of docs) {
      const content = await this.knowledgeService.getContent(item.id).catch(() => ({ content: '' }));
      let filePath: string | null = null;
      let mimeType: string | null = null;
      if (item.storedFileKey) {
        const stored = await this.storage.getObjectBuffer(item.storedFileKey).catch((err: any) => {
          this.logger.warn(`Backup: skipping missing knowledge file key="${item.storedFileKey}" for doc ${item.id}: ${err?.message ?? err}`);
          return null;
        });
        if (!stored) { knowledgeDocuments.push({ id: item.id, name: item.name, description: item.description, sourceType: item.sourceType, sourceUrl: item.sourceUrl, filePath: null, mimeType: null, content: content.content }); continue; }
        filePath = `files/knowledge/${item.id}-${this.safeName(item.name)}${extname(item.sourceUrl || item.storedFileKey)}`;
        mimeType = stored.contentType;
        pushFile(filePath, stored.buffer);
      }
      knowledgeDocuments.push({ id: item.id, name: item.name, description: item.description, sourceType: item.sourceType, sourceUrl: item.sourceUrl, filePath, mimeType, content: content.content });
    }

    const testRunsData = [];
    for (const run of testRuns) {
      const currentExecution = (run.executions ?? []).find((execution) => execution.id === run.currentExecutionId) ?? null;
      // Phase 1 of execution history: back up only the current execution's items.
      const currentItems = run.currentExecutionId
        ? (run.items ?? []).filter((item) => item.testRunExecutionId === run.currentExecutionId)
        : (run.items ?? []);
      testRunsData.push({
        id: run.id,
        name: run.name,
        description: run.description,
        status: run.status,
        executionMode: run.executionMode,
        scope: run.scope,
        scopeFilter: run.scopeFilter,
        currentExecution: currentExecution ? {
          trigger: currentExecution.trigger,
          branch: currentExecution.branch,
          commit: currentExecution.commit,
          configurationVersion: currentExecution.configurationVersion,
          workflowName: currentExecution.workflowName,
          githubRepoOwner: currentExecution.githubRepoOwner,
          githubRepoName: currentExecution.githubRepoName,
          githubWorkflowFile: currentExecution.githubWorkflowFile,
        } : null,
        automationConfiguration: run.executionMode === 'automated' && run.automationConfig ? {
          version: run.automationConfig.version,
          workflowName: run.automationConfig.workflow?.name ?? null,
          workflowFile: run.automationConfig.workflow?.workflowFile ?? null,
          branch: run.automationConfig.branch,
          commit: run.automationConfig.commit,
          testCaseIds: (run.configuredTestCases ?? []).map((item) => item.testCaseId),
        } : null,
        items: await Promise.all(currentItems.map(async (item) => ({
          id: item.id, testCaseId: item.testCaseId, executionStatus: item.executionStatus, assignedTo: item.assignedTo,
          parentOutlineId: item.parentOutlineId, outlineIdx: item.outlineIdx, tcRefId: item.tcRefId,
          snapshotTitle: item.snapshotTitle, snapshotSteps: item.snapshotSteps,
          snapshotStepsList: item.snapshotStepsList, snapshotTags: item.snapshotTags,
          snapshotFolderId: item.snapshotFolderId,
          notes: item.notes, stepStatuses: item.stepStatuses,
          jiraTicketId: item.jiraTicketId, jiraCommentId: item.jiraCommentId, jiraPostedAt: item.jiraPostedAt,
          artifacts: await Promise.all((item.artifacts ?? []).map(async (artifact) => {
            const stored = await this.storage.getObjectBuffer(artifact.storedName).catch((err: any) => {
              this.logger.warn(`Backup: skipping missing artifact key="${artifact.storedName}" for artifact ${artifact.id}: ${err?.message ?? err}`);
              return null;
            });
            if (!stored) return { id: artifact.id, originalName: artifact.originalName, mimeType: artifact.mimeType, size: artifact.size, stepIndex: artifact.stepIndex, filePath: null };
            const filePath = `files/test-run-artifacts/${artifact.id}-${this.safeName(artifact.originalName)}`;
            pushFile(filePath, stored.buffer);
            return { id: artifact.id, originalName: artifact.originalName, mimeType: artifact.mimeType, size: artifact.size, stepIndex: artifact.stepIndex, filePath };
          })),
        }))),
      });
    }

    const bundle = {
      manifest: {
        schemaVersion: SCHEMA_VERSION,
        appVersion: APP_VERSION,
        createdAt: new Date().toISOString(),
        sourceProject: { id: project.id, name: project.name, slug: project.slug },
        sections: {
          folders: folders.length, tags: tags.length, generationProfiles: profiles.length, testCases: testCases.length,
          testRuns: testRuns.length, knowledgeDocuments: knowledgeDocuments.length, aiChatSessions: sessions.length,
          aiChatFeedback: feedback.length, auditLogs: logs.length, members: members.length,
        },
        files: manifestFiles,
      },
      project: { id: project.id, name: project.name, slug: project.slug, description: project.description, color: project.color, tcPrefix: project.tcPrefix, nextRefNumber: project.nextRefNumber },
      folders: folders.map((item) => ({ id: item.id, name: item.name, description: item.description, background: item.background, parentId: item.parentId, position: item.position })),
      tags: tags.map((item) => ({ id: item.id, name: item.name, color: item.color })),
      generationProfiles: profiles.map((item) => ({ id: item.id, name: item.name, description: item.description, content: item.content })),
      testCases: testCases.map((item) => ({ id: item.id, refId: item.refId, title: item.title, content: item.content, description: item.description ?? null, folderId: item.folderId, status: item.status, priority: item.priority, isEmbedded: item.isEmbedded, sequence: item.sequence, metadata: (item.metadata ?? []).map((meta) => ({ key: meta.key, value: meta.value })), tagIds: (item.tags ?? []).map((tag) => tag.id) })),
      testRuns: testRunsData,
      knowledgeDocuments,
      aiChatSessions: sessions.map((item) => ({ id: item.id, userEmail: usersById.get(item.userId)?.email ?? null, title: item.title, messages: (item.messages ?? []).map((message) => ({ id: message.id, role: message.role, content: message.content, references: message.references, knowledgeReferences: message.knowledgeReferences })) })),
      aiChatFeedback: feedback.map((item) => ({ id: item.id, messageId: item.messageId, sessionId: item.sessionId, userEmail: usersById.get(item.userId)?.email ?? null, rating: item.rating, payload: item.payload })),
      auditLogs: logs.map((item) => ({ id: item.id, entityType: item.entityType, entityId: item.entityId, action: item.action, actorEmail: item.actorId ? usersById.get(item.actorId)?.email ?? null : null, actorSub: item.actorSub, diff: item.diff })),
      members: members.map((item) => ({ id: item.id, userEmail: item.user?.email ?? null, userName: item.user?.name ?? null, roleNames: (item.roles ?? []).map((role) => role.name) })),
      automationReportingTestRunIds: reportingSelections.map((item) => item.testRunId),
      projectDashboard: projectDashboard ? { name: projectDashboard.name, schemaVersion: projectDashboard.schemaVersion, widgets: projectDashboard.widgets } : null,
      files,
    };
    this.logger.log(
      `Collect bundle complete: projectId=${projectId}, folders=${bundle.folders.length}, tags=${bundle.tags.length}, profiles=${bundle.generationProfiles.length}, testCases=${bundle.testCases.length}, testRuns=${bundle.testRuns.length}, docs=${bundle.knowledgeDocuments.length}, sessions=${bundle.aiChatSessions.length}, feedback=${bundle.aiChatFeedback.length}, auditLogs=${bundle.auditLogs.length}, members=${bundle.members.length}, fileCount=${bundle.files.size}`,
    );
    return bundle;
  }

  private async loadBundle(buffer: Buffer): Promise<BackupBundle> {
    const zip = await JSZip.loadAsync(buffer);
    const read = async <T>(path: string): Promise<T> => {
      const file = zip.file(path);
      if (!file) throw new BadRequestException(`Backup ZIP is missing ${path}`);
      return JSON.parse(await file.async('string')) as T;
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
    const users = await this.userRepo.find({ where: { email: In([...new Set([...memberEmails, ...chatEmails])]) }, select: ['email'] });
    const userEmails = new Set(users.map((item) => item.email.toLowerCase()));
    const roles = await this.roleRepo.find({ select: ['name'] });
    const roleNames = new Set(roles.map((item) => item.name));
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

  /** Default suite of the target project, creating one if the project has none. */
  private async resolveDefaultTestSuiteId(em: DataSource['manager'], projectId: number): Promise<number> {
    const repo = em.getRepository(TestSuite);
    const existing =
      (await repo.findOne({ where: { projectId, isDefault: true } })) ??
      (await repo.findOne({ where: { projectId }, order: { position: 'ASC', id: 'ASC' } }));
    if (existing) return existing.id;
    const inserted = await em.insert(TestSuite, {
      name: 'Default TestSuite', description: 'Default test suite', projectId, position: 0, isDefault: true,
    });
    return Number(inserted.identifiers[0].id);
  }

  private async deleteProjectData(em: DataSource['manager'], projectId: number) {
    await em.query(`DELETE FROM audit_logs WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM ai_chat_feedback WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM ai_chat_sessions WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM generation_profiles WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM knowledge_documents WHERE "projectId" = $1`, [projectId]);
    // Reporting snapshots describe the old target project and intentionally are
    // not imported from a backup; a restored selection waits for a fresh daily run.
    await em.query(`DELETE FROM project_automation_failure_rate_snapshots WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM project_automation_reporting_settings WHERE "projectId" = $1`, [projectId]);
    if (this.reports) {
      const runs = await em.query(`SELECT id FROM test_runs WHERE "projectId" = $1 ORDER BY id FOR UPDATE`, [projectId]);
      for (const run of runs) await this.reports.deleteRunReports(run.id, em);
    }
    await em.query(`DELETE FROM test_runs WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM test_case_tags WHERE "testCaseId" IN (SELECT id FROM test_cases WHERE "projectId" = $1)`, [projectId]);
    await em.query(`DELETE FROM test_cases WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM tags WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM folders WHERE "projectId" = $1`, [projectId]);
    await em.query(`DELETE FROM project_member_roles WHERE "projectMemberId" IN (SELECT id FROM project_members WHERE "projectId" = $1)`, [projectId]);
    await em.query(`DELETE FROM project_members WHERE "projectId" = $1`, [projectId]);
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
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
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
