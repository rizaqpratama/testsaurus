import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { AutomationRepairTriage, AutomationRepairPublicationStatus, AutomationRepairSourceMode } from '@testsaurus/shared';

import type { AutomationRepairJobStatus, AutomationRepairPhase, AutomationRepairFailureSnapshot, AutomationRepairResult } from '@testsaurus/shared';
export type { AutomationRepairJobStatus, AutomationRepairPhase, AutomationRepairFailureSnapshot, AutomationRepairResult } from '@testsaurus/shared';

@Entity('automation_repair_jobs')
@Index(['projectId', 'testRunId', 'executionId', 'createdAt'])
@Index(['status', 'createdAt'])
@Index('UQ_repair_execution', ['executionId'], { unique: true, where: '"archivedToJobId" IS NULL' })
@Index('UQ_automation_repair_dedupe', ['dedupeKey'], { unique: true })
export class AutomationRepairJob {
  @Column({ type: 'int', default: 1 }) protocolVersion: number;
  @Column({ type: 'int', nullable: true }) archivedToJobId: number | null;
  @Column({ type: 'varchar', length: 16, default: 'manual' }) trigger: 'manual' | 'ingest';
  @Column({ type: 'jsonb', nullable: true }) buildState: import('@testsaurus/shared').RepairBuildState | null;

  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  projectId: number;

  @Column({ type: 'int' })
  testRunId: number;

  @Column({ type: 'int' })
  executionId: number;

  @Column({ type: 'int' })
  createdByUserId: number;

  @Column({ type: 'varchar', length: 255 })
  dedupeKey: string;

  @Column({ type: 'varchar', length: 255 })
  repositoryOwner: string;

  @Column({ type: 'varchar', length: 255 })
  repositoryName: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  sourceCommit: string | null;

  @Column({ type: 'varchar', length: 32, default: 'execution_commit' })
  sourceMode: AutomationRepairSourceMode;

  @Column({ type: 'varchar', length: 200, nullable: true })
  executionCommit: string | null;

  @Column({ type: 'varchar', length: 32, default: 'off' })
  publicationStatus: AutomationRepairPublicationStatus;

  @Column({ type: 'timestamp', nullable: true }) publicationRequestedAt: Date | null;
  @Column({ type: 'text', nullable: true }) publicationError: string | null;
  @Column({ type: 'text', nullable: true }) pullRequestUrl: string | null;
  @Column({ type: 'varchar', length: 200, nullable: true }) publicationCommit: string | null;
  @Column({ type: 'varchar', length: 64, nullable: true }) publicationLeaseToken: string | null;
  @Column({ type: 'timestamp', nullable: true }) publicationLeaseExpiresAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  sourceBranch: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  workflowFile: string | null;

  @Column({ type: 'text', nullable: true })
  jobPlanYaml: string | null;

  @Column({ type: 'jsonb' })
  failures: AutomationRepairFailureSnapshot[];

  @Column({ type: 'varchar', length: 32, default: 'queued' })
  status: AutomationRepairJobStatus;

  @Column({ type: 'varchar', length: 32, default: 'queued' })
  phase: AutomationRepairPhase;

  @Column({ type: 'text', nullable: true })
  statusMessage: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  workerId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  leaseToken: string | null;

  @Column({ type: 'timestamp', nullable: true })
  leaseExpiresAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  heartbeatAt: Date | null;

  @Column({ type: 'int', default: 0 })
  attemptCount: number;

  @Column({ type: 'int', default: 0 }) recoveryCount: number;

  @Column({ type: 'text', nullable: true })
  diagnosis: string | null;

  @Column({ type: 'text', nullable: true })
  patchDiff: string | null;

  @Column({ type: 'jsonb', nullable: true })
  triage: AutomationRepairTriage | null;

  @Column({ type: 'jsonb', nullable: true })
  result: AutomationRepairResult | null;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  finishedAt: Date | null;
}
