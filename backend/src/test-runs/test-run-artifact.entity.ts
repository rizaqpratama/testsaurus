import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { TestRunItem } from './test-run-item.entity';

@Entity('test_run_artifacts')
export class TestRunArtifact {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  testRunItemId: number;

  @ManyToOne(() => TestRunItem, (item) => item.artifacts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunItemId' })
  testRunItem: TestRunItem;

  @Column()
  originalName: string;

  @Column()
  storedName: string;

  @Column()
  mimeType: string;

  @Column()
  size: number;

  @Column({ type: 'int', nullable: true })
  stepIndex: number | null;

  @CreateDateColumn()
  createdAt: Date;
}
