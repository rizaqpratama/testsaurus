import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { LlmModelCard } from '../llm-model-cards/llm-model-card.entity';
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

  @Column({ type: 'int', nullable: true })
  usedLlmModelCardId: number | null;

  @ManyToOne(() => LlmModelCard, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'usedLlmModelCardId' })
  usedLlmModelCard: LlmModelCard | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  usedLlmProvider: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  usedLlmModelCardLabel: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
