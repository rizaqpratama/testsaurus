import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { Project } from '../projects/project.entity';
import { User } from '../users/user.entity';
import { LlmModelCard } from '../llm-model-cards/llm-model-card.entity';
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
