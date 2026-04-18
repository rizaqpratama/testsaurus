import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';
import { Scope } from '../common/scopes';

@Entity('api_keys')
export class ApiKey {
  @PrimaryGeneratedColumn()
  id: number;

  /** bcrypt hash of the plain key — never selected by default */
  @Column({ select: false })
  keyHash: string;

  /** First 16 chars of the plain key for display (e.g. "tstsk_live_a1b2c3d4") */
  @Column()
  keyPrefix: string;

  @Column()
  name: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column()
  userId: number;

  /** Subset of scopes granted to this key. Defaults to WRITE_TEST_CASES + READ_TEST_RUNS. */
  @Column('simple-array')
  scopes: Scope[];

  /**
   * Which projects this key can access. null = all projects.
   * When non-null, the key is restricted to only these projectIds.
   */
  @Column('simple-array', { nullable: true })
  projectIds: number[] | null;

  @Column({ type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastUsedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
