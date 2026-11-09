import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  OneToMany,
  ManyToMany,
  JoinTable,
  JoinColumn,
} from 'typeorm';
import { Project } from '../projects/project.entity';
import { Folder } from '../folders/folder.entity';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import {
  TestCaseStatus,
  TestCasePriority,
  TestCaseAutomationCoverage,
} from '@testsaurus/shared';

@Entity('test_cases')
export class TestCase {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true, unique: true })
  refId: string;

  @Column()
  title: string;

  @Column({ type: 'text', default: '' })
  content: string;

  @Column({ nullable: true, type: 'text' })
  description: string | null;

  @Column({ nullable: true })
  folderId: number | null;

  // SET NULL, not CASCADE: trashed cases must survive their folder being deleted.
  @ManyToOne(() => Folder, (f) => f.testCases, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'folderId' })
  folder: Folder | null;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, (p) => p.testCases, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column({ default: 'draft' })
  status: TestCaseStatus;

  @Column({ default: 'medium' })
  priority: TestCasePriority;

  @Column({ default: 'manual' })
  automationTestCoverage: TestCaseAutomationCoverage;

  @Column({ default: false })
  isEmbedded: boolean;

  /**
   * Manual position within the folder (1-based; folderId NULL forms its own
   * group). Reads tiebreak on id, so duplicates are tolerated rather than
   * constrained away.
   */
  @Column({ default: 0 })
  sequence: number;

  @OneToMany(() => TestCaseMetadata, (m) => m.testCase, { cascade: true })
  metadata: TestCaseMetadata[];

  @ManyToMany(() => Tag, (tag) => tag.testCases, { cascade: ['insert'] })
  @JoinTable({
    name: 'test_case_tags',
    joinColumn: { name: 'testCaseId' },
    inverseJoinColumn: { name: 'tagId' },
  })
  tags: Tag[];

  /** Set while the case sits in the project Trash; the row keeps its refId. */
  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @Column({ type: 'int', nullable: true })
  deletedById: number | null;

  /** Folder breadcrumb at delete time, used to rebuild the folder on restore. */
  @Column({ type: 'text', nullable: true })
  deletedFolderPath: string | null;

  /** Groups cases trashed by one bulk/folder action so Undo restores them together. */
  @Column({ type: 'uuid', nullable: true })
  trashBatchId: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
