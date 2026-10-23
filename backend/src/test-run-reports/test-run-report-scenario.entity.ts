import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';
import type { AllureOutcome, ReportScenarioDetail, ReportParameter } from '@testsaurus/shared';

@Entity('test_run_report_scenarios')
@Index('IDX_test_run_report_scenarios_generation', ['generationId'])
@Index('IDX_test_run_report_scenarios_outcome', ['generationId', 'status'])
@Index('IDX_test_run_report_scenarios_name', ['generationId', 'name'])
@Index('IDX_test_run_report_scenarios_duration', ['generationId', 'durationMs'])
@Index('IDX_test_run_report_scenarios_mapping', ['generationId', 'mapping'])
@Index('IDX_test_run_report_scenarios_suite', { synchronize: false })
@Index('IDX_test_run_report_scenarios_tags', { synchronize: false })
export class TestRunReportScenario {
  @PrimaryColumn({ type: 'varchar', length: 256 })
  id: string;

  @PrimaryColumn({ type: 'uuid' })
  generationId: string;

  @Column({ type: 'varchar', length: 512 })
  name: string;

  @Column({ type: 'text', nullable: true })
  fullName: string | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  originalUuid: string | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  historyId: string | null;

  @Column({ type: 'varchar', length: 512 })
  bundle: string;

  @Column({ type: 'varchar', length: 16 })
  status: AllureOutcome;

  @Column({ type: 'bigint', nullable: true })
  durationMs: number | null;

  @Column({ type: 'bigint', nullable: true })
  start: number | null;

  @Column({ type: 'bigint', nullable: true })
  stop: number | null;

  @Column({ type: 'text', array: true, default: () => "'{}'::text[]" })
  suite: string[];

  @Column({ type: 'text', array: true, default: () => "'{}'::text[]" })
  tags: string[];

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  parameters: ReportParameter[];

  @Column({ type: 'varchar', length: 16 })
  mapping: 'matched' | 'unmatched' | 'ambiguous';

  @Column({ type: 'integer', nullable: true })
  testCaseId: number | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  tcRefId: string | null;

  @Column({ type: 'integer', default: 1 })
  attemptCount: number;

  @Column({ type: 'boolean', default: false })
  flaky: boolean;

  @Column({ type: 'boolean', default: false })
  muted: boolean;

  @Column({ type: 'jsonb' })
  detail: ReportScenarioDetail;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}
