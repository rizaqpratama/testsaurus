import { Injectable, Logger, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { DataSource, In, Repository } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { StorageService } from '../../platform/public/storage.service';
import { CatalogBackupFacade } from '../../test-management/public/catalog-backup.facade';
import { ExecutionCatalogFacade } from '../../test-management/public/execution-catalog.facade';
import { BackupFileMap, BackupRow, ExecutionBackupParticipant } from '../../test-management/public/project-backup-participants';
import { ProjectAutomationReportingSettings } from '../domain/project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from '../domain/project-dashboard-automation-test-run.entity';
import { TestRunArtifact } from '../domain/test-run-artifact.entity';
import { TestRunAutomationConfig } from '../domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../domain/test-run-configured-test-case.entity';
import { TestRunExecution } from '../domain/test-run-execution.entity';
import { TestRunItem } from '../domain/test-run-item.entity';
import { TestRun } from '../domain/test-run.entity';
import { ExecutionDashboardBackupFacade } from './execution-dashboard-backup.facade';

@Injectable()
export class ExecutionProjectBackupFacade implements ExecutionBackupParticipant {
  private readonly logger = new Logger(ExecutionProjectBackupFacade.name);

  constructor(
    @InjectRepository(TestRun) private readonly runs: Repository<TestRun>,
    private readonly dataSource: DataSource,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly catalog: CatalogBackupFacade,
    private readonly executionCatalog: ExecutionCatalogFacade,
    private readonly dashboards: ExecutionDashboardBackupFacade,
    private readonly storage: StorageService,
  ) {}

  async exportProject(scope: DatabaseTransactionScope, projectId: number): Promise<{
    testRuns: BackupRow[]; reportingTestRunIds: number[]; dashboard: BackupRow | null;
  }> {
    return this.transactions.within(scope, async () => {
      const runs = await this.runs.find({ where: { projectId }, relations: ['items', 'items.artifacts', 'automationConfig', 'configuredTestCases', 'executions'], order: { createdAt: 'ASC' } });
      const selections = await this.dataSource.getRepository(ProjectDashboardAutomationTestRun).find({ where: { projectId } });
      const dashboard = await this.dashboards.exportDefault(scope, projectId);
      const workflows = await this.executionCatalog.workflowDefinitions([...new Set(runs
        .map(run => run.automationConfig?.testSuiteWorkflowId).filter((id): id is number => id != null))], scope);
      const workflowsById = new Map(workflows.map(workflow => [workflow.id, workflow]));
      const testRuns: BackupRow[] = [];
      for (const run of runs) {
        const currentExecution = (run.executions ?? []).find(execution => execution.id === run.currentExecutionId) ?? null;
        const currentItems = run.currentExecutionId
          ? (run.items ?? []).filter(item => item.testRunExecutionId === run.currentExecutionId)
          : (run.items ?? []);
        const workflow = run.automationConfig ? workflowsById.get(run.automationConfig.testSuiteWorkflowId) : null;
        testRuns.push({
          id: run.id, name: run.name, description: run.description, status: run.status,
          executionMode: run.executionMode, scope: run.scope, scopeFilter: run.scopeFilter,
          currentExecution: currentExecution ? {
            trigger: currentExecution.trigger, branch: currentExecution.branch, commit: currentExecution.commit,
            configurationVersion: currentExecution.configurationVersion, workflowName: currentExecution.workflowName,
            githubRepoOwner: currentExecution.githubRepoOwner, githubRepoName: currentExecution.githubRepoName,
            githubWorkflowFile: currentExecution.githubWorkflowFile,
          } : null,
          automationConfiguration: run.executionMode === 'automated' && run.automationConfig ? {
            version: run.automationConfig.version, workflowName: workflow?.name ?? null,
            workflowFile: workflow?.workflowFile ?? null, branch: run.automationConfig.branch,
            commit: run.automationConfig.commit,
            testCaseIds: (run.configuredTestCases ?? []).map(item => item.testCaseId),
          } : null,
          items: currentItems.map(item => ({
            id: item.id, testCaseId: item.testCaseId, executionStatus: item.executionStatus,
            assignedTo: item.assignedTo, parentOutlineId: item.parentOutlineId, outlineIdx: item.outlineIdx,
            tcRefId: item.tcRefId, snapshotTitle: item.snapshotTitle, snapshotSteps: item.snapshotSteps,
            snapshotStepsList: item.snapshotStepsList, snapshotTags: item.snapshotTags,
            snapshotFolderId: item.snapshotFolderId, notes: item.notes, stepStatuses: item.stepStatuses,
            jiraTicketId: item.jiraTicketId, jiraCommentId: item.jiraCommentId, jiraPostedAt: item.jiraPostedAt,
            artifacts: (item.artifacts ?? []).map(artifact => ({
              id: artifact.id, originalName: artifact.originalName, mimeType: artifact.mimeType,
              size: artifact.size, stepIndex: artifact.stepIndex, filePath: null, storedName: artifact.storedName,
            })),
          })),
        });
      }
      return { testRuns, reportingTestRunIds: selections.map(item => item.testRunId), dashboard: dashboard as BackupRow | null };
    });
  }

  async attachFiles(testRuns: BackupRow[]): Promise<BackupFileMap> {
    const files: BackupFileMap = new Map();
    for (const run of testRuns) for (const item of run.items ?? []) for (const artifact of item.artifacts ?? []) {
      const stored = await this.storage.getObjectBuffer(artifact.storedName).catch((err: any) => {
        this.logger.warn(`Backup: skipping missing artifact key="${artifact.storedName}" for artifact ${artifact.id}: ${err?.message ?? err}`);
        return null;
      });
      if (stored) {
        artifact.filePath = `files/test-run-artifacts/${artifact.id}-${this.safeName(artifact.originalName)}`;
        files.set(artifact.filePath, stored.buffer);
      }
      delete artifact.storedName;
    }
    return files;
  }

  async clearProject(scope: DatabaseTransactionScope, projectId: number): Promise<void> {
    await this.transactions.within(scope, async () => {
      const em = this.dataSource.manager;
      await em.query(`DELETE FROM project_automation_failure_rate_snapshots WHERE "projectId" = $1`, [projectId]);
      await em.query(`DELETE FROM project_automation_reporting_settings WHERE "projectId" = $1`, [projectId]);
      await em.query(`DELETE FROM test_runs WHERE "projectId" = $1`, [projectId]);
    });
  }

  async restoreRuns(scope: DatabaseTransactionScope, input: Parameters<ExecutionBackupParticipant['restoreRuns']>[1]): ReturnType<ExecutionBackupParticipant['restoreRuns']> {
    return this.transactions.within(scope, async () => {
      const { projectId, projectGithubRepoOwner, testSuiteId, testRuns, testCaseIds, folderIds, files, uploadedKeys, warnings } = input;
      const em = this.dataSource.manager;
      const runIds = new Map<number, number>();
      const itemIds = new Map<number, number>();
      for (const run of testRuns) {
        const backedUpAutomation = run.executionMode === 'automated' ? run.automationConfiguration : null;
        const targetWorkflow = backedUpAutomation
          ? await this.catalog.workflowForRestore(testSuiteId, backedUpAutomation.workflowFile, backedUpAutomation.workflowName, scope)
          : null;
        const executionMode = backedUpAutomation && targetWorkflow ? 'automated' : 'manual';
        if (backedUpAutomation && !targetWorkflow) warnings.push(`Restored test run "${run.name}" as manual because its GitHub workflow is not configured in the target suite.`);
        const inserted = await em.insert(TestRun, {
          name: run.name, description: run.description, status: run.status, projectId, executionMode,
          testSuiteId: executionMode === 'automated' ? testSuiteId : null,
          testSuiteWorkflowId: targetWorkflow?.id ?? null, scope: run.scope ?? 'full',
          scopeFilter: run.scopeFilter ?? null, branch: executionMode === 'automated' ? backedUpAutomation.branch : null,
          commit: executionMode === 'automated' ? backedUpAutomation.commit : null,
        });
        const newRunId = Number(inserted.identifiers[0].id);
        runIds.set(run.id, newRunId);
        const executionInserted = await em.insert(TestRunExecution, {
          testRunId: newRunId, executionIndex: 1, status: run.status,
          trigger: executionMode === 'automated' ? (run.currentExecution?.trigger ?? 'legacy') : 'manual',
          branch: executionMode === 'automated' ? (run.currentExecution?.branch ?? backedUpAutomation.branch) : null,
          commit: executionMode === 'automated' ? (run.currentExecution?.commit ?? backedUpAutomation.commit) : null,
          configurationVersion: executionMode === 'automated' ? (run.currentExecution?.configurationVersion ?? backedUpAutomation.version ?? 1) : null,
          testSuiteWorkflowId: targetWorkflow?.id ?? null,
          workflowName: executionMode === 'automated' ? (run.currentExecution?.workflowName ?? targetWorkflow?.name) : null,
          githubRepoOwner: executionMode === 'automated' ? (run.currentExecution?.githubRepoOwner ?? projectGithubRepoOwner ?? null) : null,
          githubRepoName: executionMode === 'automated' ? (run.currentExecution?.githubRepoName ?? targetWorkflow?.githubRepoName ?? null) : null,
          githubWorkflowFile: executionMode === 'automated' ? (run.currentExecution?.githubWorkflowFile ?? targetWorkflow?.workflowFile ?? null) : null,
        });
        const newExecutionId = Number(executionInserted.identifiers[0].id);
        await em.update(TestRun, newRunId, { currentExecutionId: newExecutionId });
        if (executionMode === 'automated') {
          await em.insert(TestRunAutomationConfig, {
            testRunId: newRunId, testSuiteWorkflowId: targetWorkflow!.id, branch: backedUpAutomation.branch,
            commit: backedUpAutomation.commit ?? null, version: backedUpAutomation.version ?? 1,
          });
          const configuredIds = (backedUpAutomation.testCaseIds ?? []).map((oldId: number) => testCaseIds.get(oldId))
            .filter((id: number | undefined): id is number => id !== undefined);
          if (configuredIds.length) await em.insert(TestRunConfiguredTestCase, configuredIds.map((testCaseId: number) => ({ testRunId: newRunId, testCaseId })));
        }
        const orderedItems = [...(run.items ?? [])].sort((a, b) => Number(a.parentOutlineId != null) - Number(b.parentOutlineId != null));
        for (const item of orderedItems) {
          // A source case that is trashed, purged or missing from the backup must not
          // cost the run its history: the item keeps its snapshot with no live source.
          const caseId = item.testCaseId == null ? null : (testCaseIds.get(item.testCaseId) ?? null);
          const parentId = item.parentOutlineId == null ? null : itemIds.get(item.parentOutlineId);
          if (item.parentOutlineId != null && parentId == null) { warnings.push(`Skipped outline row ${item.tcRefId ?? item.id} because its parent could not be restored.`); continue; }
          const itemInserted = await em.insert(TestRunItem, {
            testRunId: newRunId, testRunExecutionId: newExecutionId, testCaseId: caseId, sourceDeletedAt: caseId == null ? new Date() : null,
            executionStatus: item.executionStatus, assignedTo: item.assignedTo, notes: item.notes,
            stepStatuses: item.stepStatuses, parentOutlineId: parentId, outlineIdx: item.outlineIdx ?? null,
            tcRefId: item.tcRefId ?? null, snapshotTitle: item.snapshotTitle ?? null,
            snapshotSteps: item.snapshotSteps ?? null, snapshotStepsList: item.snapshotStepsList ?? null,
            snapshotTags: item.snapshotTags ?? null,
            snapshotFolderId: item.snapshotFolderId == null ? null : (folderIds.get(item.snapshotFolderId) ?? null),
            jiraTicketId: item.jiraTicketId, jiraCommentId: item.jiraCommentId,
            jiraPostedAt: item.jiraPostedAt ? new Date(item.jiraPostedAt) : null,
          });
          const newItemId = Number(itemInserted.identifiers[0].id);
          itemIds.set(item.id, newItemId);
          for (const artifact of item.artifacts ?? []) {
            const artifactBuffer = artifact.filePath ? files.get(artifact.filePath) : null;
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
      return { runIds, itemIds };
    });
  }

  restoreDashboard(scope: DatabaseTransactionScope, input: Parameters<ExecutionBackupParticipant['restoreDashboard']>[1]): Promise<void> {
    return this.dashboards.restoreDefault(scope, input.projectId, input.dashboard as any,
      { folders: input.folderIds, tags: input.tagIds, runs: input.runIds }, input.warnings, input.actorUserId);
  }

  async restoreReporting(scope: DatabaseTransactionScope, projectId: number, sourceRunIds: number[], runIds: Map<number, number>, warnings: string[]): Promise<void> {
    await this.transactions.within(scope, async () => {
      const restored = sourceRunIds.map(id => runIds.get(id)).filter((id): id is number => id !== undefined);
      if (!restored.length) return;
      const em = this.dataSource.manager;
      const automatedRuns = await em.getRepository(TestRun).find({ where: { id: In(restored), projectId, executionMode: 'automated' } });
      await em.insert(ProjectDashboardAutomationTestRun, automatedRuns.map(run => ({ projectId, testRunId: run.id })));
      await em.save(ProjectAutomationReportingSettings, { projectId });
      if (automatedRuns.length !== restored.length) warnings.push('Some automation reporting selections were skipped because their workflows could not be restored.');
    });
  }

  private safeName(value: string): string { return value.replace(/[^a-zA-Z0-9._-]/g, '_'); }
}
