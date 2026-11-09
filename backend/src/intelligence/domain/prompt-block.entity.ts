import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PromptVersion } from './prompt-version.entity';

@Entity('prompt_blocks')
export class PromptBlock {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  versionId: number;

  @ManyToOne(() => PromptVersion, (v) => v.blocks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'versionId' })
  version: PromptVersion;

  @Column({ length: 50 })
  key: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ default: 0 })
  position: number;
}
