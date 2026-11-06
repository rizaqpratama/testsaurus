import { CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { TestCase } from '../../test-management/domain/test-case.entity';
import { TestRun } from './test-run.entity';

@Entity('test_run_configured_test_cases')
@Index(['testRunId'])
@Index(['testCaseId'])
export class TestRunConfiguredTestCase {
  @PrimaryColumn()
  testRunId: number;

  @ManyToOne(() => TestRun, (run) => run.configuredTestCases, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @PrimaryColumn()
  testCaseId: number;

  @ManyToOne(() => TestCase, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testCaseId' })
  testCase: TestCase;

  @CreateDateColumn()
  createdAt: Date;
}
