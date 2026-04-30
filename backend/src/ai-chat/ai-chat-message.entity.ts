import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { AiChatSession } from './ai-chat-session.entity';

export interface MessageReference {
  id: number;
  refId: string;
  title: string;
  similarity?: number;
}

export interface KnowledgeReference {
  id: number;
  name: string;
}

@Entity('ai_chat_messages')
export class AiChatMessage {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  sessionId: number;

  @ManyToOne(() => AiChatSession, (s) => s.messages, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessionId' })
  session: AiChatSession;

  @Column({ length: 20 })
  role: 'user' | 'assistant';

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'jsonb', nullable: true })
  references: MessageReference[] | null;

  @Column({ type: 'jsonb', nullable: true })
  knowledgeReferences: KnowledgeReference[] | null;

  @Column({ length: 20, nullable: true })
  promptVersion: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
