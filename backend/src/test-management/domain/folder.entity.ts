import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Project } from './project.entity';
import { TestCase } from './test-case.entity';
import { TestSuite } from './test-suite.entity';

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
