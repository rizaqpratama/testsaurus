import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../users/user.entity';
import type { GlmApiMode, LlmModelCardKind, LlmProviderId } from './llm-provider';

@Entity('llm_model_cards')
export class LlmModelCard {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 20 })
  kind: LlmModelCardKind;

  @Column({ nullable: true })
  ownerUserId: number | null;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'ownerUserId' })
  owner: User | null;

  @Column()
  displayName: string;

  @Column({ type: 'varchar', length: 32 })
  provider: LlmProviderId;

  @Column()
  model: string;

  @Column({ type: 'text', nullable: true })
  baseUrl: string | null;

  /** When provider is `glm`: zhipu official SDK vs OpenAI-compatible endpoint. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  glmApiMode: GlmApiMode | null;

  @Column({ type: 'double precision', nullable: true })
  temperature: number | null;

  @Column({ type: 'int', nullable: true })
  maxOutputTokens: number | null;

  /** AES-GCM payload when BYOK is used; null means use server environment credentials. */
  @Column({ type: 'text', nullable: true })
  encryptedSecret: string | null;

  @Column({ default: true })
  enabled: boolean;

  @Column({ default: true })
  supportsChatTools: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
