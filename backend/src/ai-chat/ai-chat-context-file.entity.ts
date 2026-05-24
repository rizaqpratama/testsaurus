import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export type AiChatContextScope = 'session_temp' | 'project_knowledge';

@Entity('ai_chat_context_files')
@Index(['sessionId', 'userId'])
export class AiChatContextFile {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  sessionId: number;

  @Column()
  projectId: number;

  @Column()
  userId: number;

  @Column({ length: 255 })
  name: string;

  @Column({ length: 128 })
  mimeType: string;

  @Column({ type: 'varchar', length: 32, default: 'session_temp' })
  scope: AiChatContextScope;

  @Column({ type: 'text', nullable: true })
  storedFileKey: string | null;

  @Column({ type: 'text' })
  extractedText: string;

  @Column({ default: 0 })
  contentLength: number;

  @Column({ nullable: true })
  promotedKnowledgeDocumentId: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

