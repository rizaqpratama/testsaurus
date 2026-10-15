import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  RepairReviewVerdict,
  RepairExpectationSource,
} from '@testsaurus/shared';

@Entity('automation_repair_reviews')
export class AutomationRepairReview {
  @PrimaryGeneratedColumn() id: number;
  @Column() jobId: number;
  @Column() attemptNumber: number;
  @Column() patchDigest: string;
  @Column({ type: 'varchar', nullable: true }) publicationCommit: string | null;
  @Column() userId: number;
  @Column({ type: 'varchar' }) verdict: RepairReviewVerdict;
  @Column({ type: 'text' }) explanation: string;
  @Column({ type: 'jsonb' }) itemIds: number[];
  @Column({ type: 'varchar', default: 'not_run' }) validation:
    | 'not_run'
    | 'passed'
    | 'failed';
  @Column({ type: 'text', default: '' }) validationNote: string;
  @CreateDateColumn() createdAt: Date;
}

@Entity('automation_repair_expectations')
export class AutomationRepairExpectation {
  @PrimaryGeneratedColumn() id: number;
  @Column() projectId: number;
  @Column() testRunId: number;
  @Column() jobId: number;
  @Column() userId: number;
  @Column() repository: string;
  @Column() refId: string;
  @Column() contextRevision: string;
  @Column() caseHash: string;
  @Column({ type: 'jsonb' }) source: RepairExpectationSource;
  @Column({ default: false }) reusable: boolean;
  @CreateDateColumn() createdAt: Date;
}
