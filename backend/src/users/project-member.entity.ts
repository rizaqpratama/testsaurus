import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  ManyToMany,
  JoinColumn,
  JoinTable,
  Unique,
} from 'typeorm';
import { User } from './user.entity';
import { Role } from '../roles/role.entity';

@Entity('project_members')
@Unique(['projectId', 'userId'])
export class ProjectMember {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @Column()
  userId: number;

  @ManyToMany(() => Role, { eager: true })
  @JoinTable({
    name: 'project_member_roles',
    joinColumn: { name: 'projectMemberId' },
    inverseJoinColumn: { name: 'roleId' },
  })
  roles: Role[];

  @CreateDateColumn()
  createdAt: Date;

  @ManyToOne(() => User, (u) => u.projectMembers, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
