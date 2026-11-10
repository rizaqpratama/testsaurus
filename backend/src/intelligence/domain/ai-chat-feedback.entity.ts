import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';
import { AiChatMessage } from './ai-chat-message.entity';

export interface FeedbackPayload {
  prompt: string;
  response: string;
  context: Record<string, unknown>;
}

@Entity('ai_chat_feedback')
@Unique(['messageId'])
export class AiChatFeedback {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  messageId: number | null;

  @ManyToOne(() => AiChatMessage, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'messageId' })
  message: AiChatMessage | null;

  @Column()
  sessionId: number;

  @Column()
  projectId: number;

  @Column()
  userId: number;

  @Column({ length: 20 })
  rating: 'thumbs_up' | 'thumbs_down';

  @Column({ type: 'jsonb', nullable: true })
  payload: FeedbackPayload | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
