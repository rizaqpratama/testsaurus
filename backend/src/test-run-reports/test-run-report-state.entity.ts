import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Mutable pointer for one execution. Only a fenced worker may publish currentGenerationId. */
@Entity('test_run_report_states')
export class TestRunReportState {
  @PrimaryColumn({ type: 'integer' })
  testRunExecutionId: number;

  @Column({ type: 'uuid' })
  attemptId: string;

  @Column({ type: 'uuid', nullable: true })
  sourceId: string | null;

  @Column({ type: 'uuid', nullable: true })
  currentGenerationId: string | null;

  @Column({ type: 'uuid', nullable: true })
  previousGenerationId: string | null;

  @Column({ type: 'uuid', nullable: true })
  pendingGenerationId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'unavailable' })
  status: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  reason: string | null;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
