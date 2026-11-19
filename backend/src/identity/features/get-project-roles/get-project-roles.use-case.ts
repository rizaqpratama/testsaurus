import { Injectable, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectMember } from '../../domain/project-member.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Role } from '../../domain/role.entity';

@Injectable()
export class GetProjectRolesUseCase {
  constructor(
    @InjectRepository(ProjectMember) private readonly memberRepo: Repository<ProjectMember>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async execute(input: { userId: number; projectId: number }): Promise<Role[]> {
    const { userId, projectId } = input;

    const cacheKey = `user:roles:${userId}:${projectId}`;
    const hit = await this.cache.get<Role[]>(cacheKey);
    if (hit) return hit;
    const member = await this.memberRepo.findOne({
      where: { projectId, userId },
      relations: ['roles'],
    });
    const roles = member?.roles ?? [];
    await this.cache.set(cacheKey, roles, 600_000);
    return roles;
  }
}
