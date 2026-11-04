import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ProjectMember } from '../../domain/project-member.entity';
import { Role } from '../../domain/role.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';

@Injectable()
export class UpdateMemberRolesUseCase {
  constructor(
    @InjectRepository(ProjectMember) private readonly memberRepo: Repository<ProjectMember>,
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async execute(input: { projectId: number; userId: number; roleIds: number[] }): Promise<ProjectMember> {
    const { projectId, userId, roleIds } = input;

    const member = await this.memberRepo.findOne({
      where: { projectId, userId },
      relations: ['roles'],
    });
    if (!member) throw new NotFoundException('Member not found');

    member.roles = await this.dataSource.getRepository(Role).findByIds(roleIds);
    await this.memberRepo.save(member);
    await this.cache.del(`user:roles:${userId}:${projectId}`);
    return this.memberRepo.findOne({ where: { id: member.id }, relations: ['user', 'roles'] });
  }
}
