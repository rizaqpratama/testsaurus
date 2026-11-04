import {
  Column,
  Entity,
  JoinColumn,
  ManyToMany,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Project } from './project.entity';
import { TestCase } from './test-case.entity';

@Entity('tags')
export class Tag {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, (p) => p.tags, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column({ default: '#94a3b8' })
  color: string;

  @ManyToMany(() => TestCase, (tc) => tc.tags)
  testCases: TestCase[];
}
