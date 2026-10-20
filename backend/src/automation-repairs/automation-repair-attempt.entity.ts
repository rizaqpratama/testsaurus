import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  AutomationRepairJobStatus,
  AutomationRepairPhase,
  AutomationRepairResult,
} from './automation-repair-job.entity';
import { AutomationRepairJob } from './automation-repair-job.entity';

import type { AutomationRepairAttemptRuntimeMetadata, AutomationRepairAttemptResult } from '@testsaurus/shared';
export type { AutomationRepairClassification, AutomationRepairAttemptRuntimeMetadata, AutomationRepairAttemptResult } from '@testsaurus/shared';

@Entity('automation_repair_attempts')
@Index('UQ_automation_repair_attempt_job_number', ['jobId', 'attemptNumber'], { unique: true })
export class AutomationRepairAttempt {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  jobId: number;

  @ManyToOne(() => AutomationRepairJob, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'jobId' })
  job: AutomationRepairJob;

  @Column({ type: 'int' })
  attemptNumber: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  workerId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  finishedAt: Date | null;

  @Column({ type: 'varchar', length: 32 })
  status: AutomationRepairJobStatus;

  @Column({ type: 'varchar', length: 32 })
  phase: AutomationRepairPhase;

  @Column({ type: 'varchar', length: 200, nullable: true })
  sourceCommit: string | null;

  // Historical debugTrace values are private; new diagnostics live in worker logs.
  @Column({ type: 'jsonb', nullable: true })
  runtimeMetadata: (AutomationRepairAttemptRuntimeMetadata & { debugTrace?: unknown }) | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  sessionId: string | null;

  @Column({ type: 'text', nullable: true })
  diagnosis: string | null;

  @Column({ type: 'text', nullable: true })
  patchDiff: string | null;

  @Column({ type: 'jsonb', nullable: true })
  result: AutomationRepairAttemptResult | null;
}
