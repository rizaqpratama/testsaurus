import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectMember } from '../../domain/project-member.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';

@Injectable()
export class RemoveProjectMemberUseCase {
  constructor(
    @InjectRepository(ProjectMember) private readonly memberRepo: Repository<ProjectMember>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async execute(input: { projectId: number; userId: number }): Promise<void> {
    const { projectId, userId } = input;

    const member = await this.memberRepo.findOne({ where: { projectId, userId } });
    if (!member) throw new NotFoundException('Member not found');
    await this.memberRepo.remove(member);
    await Promise.all([
      this.cache.del(`user:roles:${userId}:${projectId}`),
      this.cache.set('projects:gen', Date.now(), 3_600_000),
    ]);
  }
}
