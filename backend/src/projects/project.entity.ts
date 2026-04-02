import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { Folder } from '../folders/folder.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { Tag } from '../tags/tag.entity';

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

  @OneToMany(() => Folder, (folder) => folder.project)
  folders: Folder[];

  @OneToMany(() => TestCase, (tc) => tc.project)
  testCases: TestCase[];

  @OneToMany(() => Tag, (tag) => tag.project)
  tags: Tag[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
