import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityFacade } from '../../../identity/public/identity.facade';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { Project } from '../../../projects/project.entity';


@Injectable()
export class ListProjectsUseCase {
  constructor(
    private readonly identity: IdentityFacade,
    @InjectRepository(Project) private readonly repo: Repository<Project>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache
  ) {}

  async execute(input: { user: User }): Promise<Project[]> {
    const { user } = input;
    const gen = (await this.cache.get<number>('projects:gen')) ?? 0;
    const cacheKey = `projects:user:${user.id}:v${gen}`;
    const hit = await this.cache.get<Project[]>(cacheKey);
    if (hit) return hit;

    const memberProjectIds = user.isSuperAdmin ? [] : await this.identity.getUserProjectIds(user.id);
    const projects = !user.isSuperAdmin && !memberProjectIds.length ? [] : user.isSuperAdmin
      ? await this.repo.find({ order: { createdAt: 'ASC' } })
      : await this.repo
          .createQueryBuilder('p')
          .where('p.id IN (:...projectIds)', { projectIds: memberProjectIds })
          .orderBy('p.createdAt', 'ASC')
          .getMany();

    await this.cache.set(cacheKey, projects, 300_000);
    return projects;
  }
}
