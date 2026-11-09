import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { LlmModelCard } from './llm-model-card.entity';

@Entity('llm_platform_settings')
export class LlmPlatformSettings {
  @PrimaryColumn({ type: 'int', default: 1 })
  id: number;

  @Column({ type: 'int', nullable: true })
  defaultSystemModelCardId: number | null;

  @ManyToOne(() => LlmModelCard, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'defaultSystemModelCardId' })
  defaultSystemModelCard: LlmModelCard | null;
}
