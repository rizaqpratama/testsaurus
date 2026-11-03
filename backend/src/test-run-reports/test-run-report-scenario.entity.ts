import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { TestRunReportScenarioMappingState } from '@testsaurus/shared';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunReportGeneration } from './test-run-report-generation.entity';

@Entity('test_run_report_scenarios')
@Index(['generationId', 'isLatestAttempt'])
@Index(['generationId', 'allureUuid'])
export class TestRunReportScenario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  generationId: string;

  @ManyToOne(() => TestRunReportGeneration, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'generationId' })
  generation: TestRunReportGeneration;

  @Column({ type: 'text' })
  allureUuid: string;

  @Column({ type: 'text', nullable: true })
  historyId: string | null;

  @Column({ type: 'text', nullable: true })
  allureTestCaseId: string | null;

  @Column({ type: 'text', nullable: true })
  fullName: string | null;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'text' })
  originalStatus: string;

  @Column({ type: 'jsonb', nullable: true })
  statusDetails: { message?: string; trace?: string; flaky?: boolean; muted?: boolean; known?: boolean } | null;

  @Column({ type: 'bigint', nullable: true })
  start: string | null;

  @Column({ type: 'bigint', nullable: true })
  stop: string | null;

  @Column({ type: 'jsonb', default: [] })
  labels: { name: string; value: string }[];

  @Column({ type: 'jsonb', default: [] })
  links: { name: string; url: string; type?: string }[];

  @Column({ type: 'jsonb', default: [] })
  parameters: Record<string, unknown>[];

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'jsonb', default: [] })
  steps: Record<string, unknown>[];

  @Column({ type: 'jsonb', default: {} })
  fixtures: { setup?: Record<string, unknown>[]; teardown?: Record<string, unknown>[] };

  @Column({ nullable: true })
  testRunItemId: number | null;

  @ManyToOne(() => TestRunItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'testRunItemId' })
  testRunItem: TestRunItem | null;

  @Column({ type: 'text' })
  mappingState: TestRunReportScenarioMappingState;

  @Column({ default: false })
  isLatestAttempt: boolean;

  @Column({ type: 'int', default: 0 })
  attemptOrder: number;

  @Column({ type: 'jsonb', default: {} })
  flags: Record<string, boolean>;
}
