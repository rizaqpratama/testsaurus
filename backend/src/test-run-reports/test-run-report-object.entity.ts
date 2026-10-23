import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('test_run_report_objects')
export class TestRunReportObject {
  @PrimaryColumn({ type: 'text' })
  storageKey: string;

  @Column({ type: 'varchar', length: 64 })
  digest: string;

  @Column({ type: 'varchar', length: 16 })
  objectType: 'source' | 'attachment';

  @Column({ type: 'varchar', length: 16, default: 'staging' })
  state: 'staging' | 'owned' | 'deleting';

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
