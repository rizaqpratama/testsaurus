import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { Project } from '../projects/project.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestCase } from '../test-cases/test-case.entity';

@Entity('folders')
export class Folder {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ nullable: true, type: 'text' })
  description: string;

  @Column({ nullable: true, type: 'text' })
  background: string;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, (p) => p.folders, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column()
  testSuiteId: number;

  @ManyToOne(() => TestSuite, (ts) => ts.folders, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testSuiteId' })
  testSuite: TestSuite;

  @Column({ nullable: true, type: 'int' })
  parentId: number;

  @ManyToOne(() => Folder, (f) => f.children, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'parentId' })
  parent: Folder;

  @OneToMany(() => Folder, (f) => f.parent)
  children: Folder[];

  @OneToMany(() => TestCase, (tc) => tc.folder)
  testCases: TestCase[];

  @Column({ default: 0 })
  position: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
