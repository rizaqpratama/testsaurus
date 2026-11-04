import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { TestCase } from './test-case.entity';

@Entity('test_case_metadata')
@Unique(['testCaseId', 'key'])
export class TestCaseMetadata {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  testCaseId: number;

  @ManyToOne(() => TestCase, (tc) => tc.metadata, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testCaseId' })
  testCase: TestCase;

  @Column()
  key: string;

  @Column({ type: 'text' })
  value: string;
}
