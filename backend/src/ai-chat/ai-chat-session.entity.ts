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
import { User } from '../identity/domain/user.entity';
import { LlmModelCard } from '../llm-model-cards/llm-model-card.entity';
import { Project } from '../test-management/domain/project.entity';
import { AiChatMessage } from './ai-chat-message.entity';

@Entity('ai_chat_sessions')
export class AiChatSession {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ nullable: true, length: 200 })
  title: string | null;

  @Column({ nullable: true, length: 64 })
  activeIntent: string | null;

  @Column({ nullable: true, length: 64 })
  lastStableIntent: string | null;

  @Column({ type: 'int', nullable: true })
  activeWorkflowRunId: number | null;

  @Column({ type: 'jsonb', nullable: true })
  pendingAction: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  intentHistory: Array<{ intent: string; confidence: number; at: string }> | null;

  @Column({ type: 'int', nullable: true })
  selectedModelCardId: number | null;

  @ManyToOne(() => LlmModelCard, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'selectedModelCardId' })
  selectedModelCard: LlmModelCard | null;

  @OneToMany(() => AiChatMessage, (m) => m.session, { cascade: true })
  messages: AiChatMessage[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
