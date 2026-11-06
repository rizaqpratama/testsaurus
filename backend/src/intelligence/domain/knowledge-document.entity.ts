import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Project } from '../../test-management/domain/project.entity';

export type SourceType = 'manual' | 'file' | 'confluence';

@Entity('knowledge_documents')
export class KnowledgeDocument {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column()
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 20 })
  sourceType: SourceType;

  /** For 'confluence': original page URL. For 'file': original filename. */
  @Column({ type: 'text', nullable: true })
  sourceUrl: string | null;

  /** S3 key for uploaded files (txt, md, pdf) — null for manual/confluence. */
  @Column({ type: 'text', nullable: true })
  storedFileKey: string | null;

  /** Total character count of the extracted plain text. */
  @Column({ type: 'int', default: 0 })
  contentLength: number;

  /** Number of chunks currently indexed. Updated after each index run. */
  @Column({ type: 'int', default: 0 })
  chunkCount: number;

  /** Null until first successful index; updated on each reindex. */
  @Column({ type: 'timestamptz', nullable: true })
  indexedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
