import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { TestRunReportGeneration } from './test-run-report-generation.entity';

@Entity('test_run_report_attachments')
@Index(['generationId'])
@Index(['generationId', 'storageKey'], { unique: true })
export class TestRunReportAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  generationId: string;

  @ManyToOne(() => TestRunReportGeneration, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'generationId' })
  generation: TestRunReportGeneration;

  @Column({ type: 'text' })
  scenarioUuid: string;

  @Column({ type: 'text', nullable: true })
  stepPath: string | null;

  @Column({ type: 'text', nullable: true })
  fixtureKind: string | null;

  @Column({ type: 'text' })
  zipSourcePath: string;

  @Column({ type: 'text' })
  displayName: string;

  @Column({ type: 'text' })
  mediaType: string;

  @Column({ type: 'int', nullable: true })
  size: number | null;

  @Column({ type: 'text' })
  storageKey: string;
}
