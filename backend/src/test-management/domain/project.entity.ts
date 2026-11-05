import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Folder } from './folder.entity';
import { Tag } from './tag.entity';
import { TestCase } from './test-case.entity';
import { TestSuite } from './test-suite.entity';

@Entity('projects')
export class Project {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  name: string;

  @Column({ unique: true })
  slug: string;

  @Column({ nullable: true, type: 'text' })
  description: string;

  @Column({ default: '#6366f1' })
  color: string;

  @Column({ nullable: true, length: 10, unique: true })
  tcPrefix: string | null;

  @Column({ default: 0 })
  nextRefNumber: number;

  @Column({ nullable: true })
  githubRepoOwner: string | null;

  @OneToMany(() => Folder, (folder) => folder.project)
  folders: Folder[];

  @OneToMany(() => TestCase, (tc) => tc.project)
  testCases: TestCase[];

  @OneToMany(() => Tag, (tag) => tag.project)
  tags: Tag[];

  @OneToMany(() => TestSuite, (ts) => ts.project)
  testSuites: TestSuite[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
