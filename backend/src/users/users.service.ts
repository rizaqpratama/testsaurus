import {
  Injectable,
  NotFoundException,
  ConflictException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from './user.entity';
import { ProjectMember } from './project-member.entity';
import { Role } from '../roles/role.entity';
import { SyncUserDto } from './dto/sync-user.dto';

@Injectable()
export class UsersService implements OnModuleInit {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(ProjectMember)
    private readonly memberRepo: Repository<ProjectMember>,
    private readonly dataSource: DataSource,
  ) {}

  async onModuleInit() {
    // No-op: migration of old role strings to new roles is handled via
    // the new many-to-many. Existing members without roles will have roles = [].
    // Admins should reassign via the members page.
  }

  async syncUser(dto: SyncUserDto): Promise<User> {
    let user = await this.userRepo.findOne({ where: { auth0Sub: dto.sub } });

    if (!user) {
      const total = await this.userRepo.count();
      user = this.userRepo.create({
        auth0Sub: dto.sub,
        email: dto.email,
        name: dto.name,
        picture: dto.picture ?? null,
        isSuperAdmin: total === 0,
      });
    } else {
      user.email = dto.email;
      user.name = dto.name;
      if (dto.picture) user.picture = dto.picture;
    }

    return this.userRepo.save(user);
  }

  async findByAuth0Sub(sub: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { auth0Sub: sub } });
  }

  async findAll(): Promise<User[]> {
    return this.userRepo.find({ order: { createdAt: 'ASC' } });
  }

  async updateSuperAdmin(id: number, isSuperAdmin: boolean): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`User #${id} not found`);
    user.isSuperAdmin = isSuperAdmin;
    return this.userRepo.save(user);
  }

  async getProjectMembers(projectId: number): Promise<ProjectMember[]> {
    return this.memberRepo.find({
      where: { projectId },
      relations: ['user', 'roles'],
      order: { createdAt: 'ASC' },
    });
  }

  async addProjectMember(projectId: number, userId: number, roleIds: number[]): Promise<ProjectMember> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    const existing = await this.memberRepo.findOne({ where: { projectId, userId } });
    if (existing) throw new ConflictException('User is already a member of this project');

    const roles = await this.dataSource.getRepository(Role).findByIds(roleIds);

    const member = this.memberRepo.create({ projectId, userId, roles });
    const saved = await this.memberRepo.save(member);
    return this.memberRepo.findOne({ where: { id: saved.id }, relations: ['user', 'roles'] });
  }

  async updateMemberRoles(projectId: number, userId: number, roleIds: number[]): Promise<ProjectMember> {
    const member = await this.memberRepo.findOne({
      where: { projectId, userId },
      relations: ['roles'],
    });
    if (!member) throw new NotFoundException('Member not found');

    member.roles = await this.dataSource.getRepository(Role).findByIds(roleIds);
    await this.memberRepo.save(member);
    return this.memberRepo.findOne({ where: { id: member.id }, relations: ['user', 'roles'] });
  }

  async removeProjectMember(projectId: number, userId: number): Promise<void> {
    const member = await this.memberRepo.findOne({ where: { projectId, userId } });
    if (!member) throw new NotFoundException('Member not found');
    await this.memberRepo.remove(member);
  }

  async getUserProjectRoles(userId: number, projectId: number): Promise<Role[]> {
    const member = await this.memberRepo.findOne({
      where: { projectId, userId },
      relations: ['roles'],
    });
    return member?.roles ?? [];
  }
}
