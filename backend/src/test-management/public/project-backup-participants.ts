import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';

export type BackupRow = Record<string, any>;
export type BackupIdMap = Map<number, number>;
export type BackupFileMap = Map<string, Buffer>;

export interface ExecutionBackupParticipant {
  exportProject(scope: DatabaseTransactionScope, projectId: number): Promise<{
    testRuns: BackupRow[];
    reportingTestRunIds: number[];
    dashboard: BackupRow | null;
  }>;
  attachFiles(testRuns: BackupRow[]): Promise<BackupFileMap>;
  clearProject(scope: DatabaseTransactionScope, projectId: number): Promise<void>;
  restoreRuns(scope: DatabaseTransactionScope, input: {
    projectId: number;
    projectGithubRepoOwner: string | null;
    testSuiteId: number;
    testRuns: BackupRow[];
    testCaseIds: BackupIdMap;
    folderIds: BackupIdMap;
    files: BackupFileMap;
    uploadedKeys: string[];
    warnings: string[];
  }): Promise<{ runIds: BackupIdMap; itemIds: BackupIdMap }>;
  restoreDashboard(scope: DatabaseTransactionScope, input: {
    projectId: number;
    dashboard: BackupRow | null;
    folderIds: BackupIdMap;
    tagIds: BackupIdMap;
    runIds: BackupIdMap;
    warnings: string[];
    actorUserId: number | null;
  }): Promise<void>;
  restoreReporting(scope: DatabaseTransactionScope, projectId: number, sourceRunIds: number[], runIds: BackupIdMap, warnings: string[]): Promise<void>;
}

export interface IntelligenceBackupParticipant {
  exportProject(scope: DatabaseTransactionScope, projectId: number): Promise<{
    profiles: BackupRow[];
    knowledgeDocuments: BackupRow[];
    sessions: BackupRow[];
    feedback: BackupRow[];
  }>;
  attachFiles(documents: BackupRow[]): Promise<BackupFileMap>;
  clearProject(scope: DatabaseTransactionScope, projectId: number): Promise<void>;
  restoreProfiles(scope: DatabaseTransactionScope, projectId: number, profiles: BackupRow[]): Promise<void>;
  restoreKnowledge(scope: DatabaseTransactionScope, projectId: number, documents: BackupRow[], files: BackupFileMap, uploadedKeys: string[], warnings: string[]): Promise<Array<{ id: number; content: string }>>;
  restoreChat(scope: DatabaseTransactionScope, projectId: number, sessions: BackupRow[], feedback: BackupRow[], usersByEmail: Map<string, { id: number }>): Promise<void>;
  afterRestore(projectId: number, documents: Array<{ id: number; content: string }>): Promise<void>;
}

/** Each owning context registers its own participant from its module; the coordinator reads them by owner. */
@Injectable()
export class ProjectBackupParticipants {
  private execution?: ExecutionBackupParticipant;
  private intelligence?: IntelligenceBackupParticipant;

  registerExecution(execution: ExecutionBackupParticipant): void {
    if (this.execution) throw new Error('Execution backup participant is already registered');
    this.execution = execution;
  }

  registerIntelligence(intelligence: IntelligenceBackupParticipant): void {
    if (this.intelligence) throw new Error('Intelligence backup participant is already registered');
    this.intelligence = intelligence;
  }

  get executionParticipant(): ExecutionBackupParticipant {
    if (!this.execution) throw new Error('Execution backup participant is not registered');
    return this.execution;
  }

  get intelligenceParticipant(): IntelligenceBackupParticipant {
    if (!this.intelligence) throw new Error('Intelligence backup participant is not registered');
    return this.intelligence;
  }
}
