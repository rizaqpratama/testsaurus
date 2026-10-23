import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('test_run_report_attachments')
@Index('IDX_test_run_report_attachments_generation', ['generationId'])
export class TestRunReportAttachment {
  @PrimaryColumn({ type: 'varchar', length: 256 })
  id: string;

  @PrimaryColumn({ type: 'uuid' })
  generationId: string;

  @Column({ type: 'text' })
  sourcePath: string;

  @Column({ type: 'varchar', length: 128 })
  mimeType: string;

  @Column({ type: 'bigint' })
  size: number;

  @Column({ type: 'text' })
  storageKey: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}
