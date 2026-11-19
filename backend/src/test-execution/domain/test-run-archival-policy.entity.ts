import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { ArchivalNameMode, ArchivalStatusMode, TestRunExecutionMode, TestRunStatus } from '@testsaurus/shared';
import { Schedule } from '../../platform/scheduling/entities/schedule.entity';

@Entity('test_run_archival_policies')
@Index(['projectId'])
@Index(['scheduleId'], { unique: true })
export class TestRunArchivalPolicyEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'int' })
  projectId: number;

  @Column({ type: 'uuid' })
  scheduleId: string;

  @ManyToOne(() => Schedule, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'scheduleId' })
  schedule: Schedule;

  @Column({ type: 'varchar', length: 16, nullable: true })
  statusMode: ArchivalStatusMode | null;

  @Column({ type: 'text', array: true, default: '{}' })
  statuses: TestRunStatus[];

  @Column({ type: 'varchar', length: 16, nullable: true })
  nameMode: ArchivalNameMode | null;

  @Column({ type: 'text', nullable: true })
  namePattern: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  executionMode: TestRunExecutionMode | null;

  @Column({ type: 'int' })
  olderThanDays: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
