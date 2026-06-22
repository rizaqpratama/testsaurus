import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { ProjectMember } from './project-member.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  auth0Sub: string;

  @Column()
  email: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  picture: string;

  @Column({ default: false })
  isSuperAdmin: boolean;

  /** AES-256-GCM ciphertext (v1:-prefixed) encrypted by IntegrationCredentialsCryptoService. */
  @Column({ type: 'text', nullable: true, select: false })
  jiraToken: string | null;

  @Column({ nullable: true })
  jiraBaseUrl: string | null;

  /** AES-256-GCM ciphertext (v1:-prefixed) encrypted by IntegrationCredentialsCryptoService. */
  @Column({ type: 'text', nullable: true, select: false })
  confluenceToken: string | null;

  /** AES-256-GCM ciphertext (v1:-prefixed) encrypted by IntegrationCredentialsCryptoService. */
  @Column({ type: 'text', nullable: true, select: false })
  bambooToken: string | null;

  @Column({ nullable: true })
  confluenceBaseUrl: string | null;

  @Column({ nullable: true })
  confluenceEmail: string | null;

  /** AES-256-GCM ciphertext (v1:-prefixed) encrypted by IntegrationCredentialsCryptoService. */
  @Column({ type: 'text', nullable: true, select: false })
  cucumberAccessToken: string | null;

  @Column({ nullable: true })
  cucumberClientId: string | null;

  @Column({ nullable: true })
  cucumberUid: string | null;

  /** AES-256-GCM ciphertext (v1:-prefixed) encrypted by IntegrationCredentialsCryptoService. */
  @Column({ type: 'text', nullable: true, select: false })
  githubToken: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => ProjectMember, (m) => m.user)
  projectMembers: ProjectMember[];
}
