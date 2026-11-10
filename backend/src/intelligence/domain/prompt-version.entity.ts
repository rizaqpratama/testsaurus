import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PromptBlock } from './prompt-block.entity';

@Entity('prompt_versions')
export class PromptVersion {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 50 })
  label: string;

  @Column({ default: false })
  isActive: boolean;

  @OneToMany(() => PromptBlock, (b) => b.version, { cascade: true, eager: true })
  blocks: PromptBlock[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
