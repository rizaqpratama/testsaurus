import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One piece of future execution scope (configured case, outline selection or
 * job assignment) removed when a case was trashed. Kept so a restore can offer
 * to put it back; it is never re-applied without an explicit review.
 */
@Entity('test_case_trash_removals')
export class TestCaseTrashRemoval {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @Index()
  @Column()
  testCaseId: number;

  @Index()
  @Column({ type: 'uuid' })
  trashBatchId: string;

  @Column({ type: 'varchar', length: 32 })
  kind: 'configured' | 'outline_selection' | 'layout_assignment';

  @Column({ type: 'int', nullable: true })
  testRunId: number | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  payload: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
