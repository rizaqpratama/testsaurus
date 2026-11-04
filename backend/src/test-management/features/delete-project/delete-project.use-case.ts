import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../../projects/project.entity';
import { bumpProjectsGeneration, requireProject } from '../../domain/project-rules';


@Injectable()
export class DeleteProjectUseCase {
  constructor(
    @InjectRepository(Project) private readonly repo: Repository<Project>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache
  ) {}

  async execute(input: { id: number }): Promise<void> {
    const { id } = input;
    const project = await requireProject(this.repo, id);
    await this.repo.remove(project);
    await bumpProjectsGeneration(this.cache);
  }
}
