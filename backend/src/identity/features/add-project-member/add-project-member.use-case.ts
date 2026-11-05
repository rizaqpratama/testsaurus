import { Injectable, Inject, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { ProjectMember } from '../../domain/project-member.entity';
import { Role } from '../../domain/role.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';

@Injectable()
export class AddProjectMemberUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(ProjectMember) private readonly memberRepo: Repository<ProjectMember>,
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async execute(input: { projectId: number; userId: number; roleIds: number[] }): Promise<ProjectMember> {
    const { projectId, userId, roleIds } = input;

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    const existing = await this.memberRepo.findOne({ where: { projectId, userId } });
    if (existing) throw new ConflictException('User is already a member of this project');

    const roles = await this.dataSource.getRepository(Role).findByIds(roleIds);

    const member = this.memberRepo.create({ projectId, userId, roles });
    const saved = await this.memberRepo.save(member);
    await Promise.all([
      this.cache.del(`user:roles:${userId}:${projectId}`),
      this.cache.set('projects:gen', Date.now(), 3_600_000),
    ]);
    return this.memberRepo.findOne({ where: { id: saved.id }, relations: ['user', 'roles'] });
  }
}
