import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../../projects/project.entity';
import { bumpProjectsGeneration, requireProject, slugify } from '../../domain/project-rules';
import { UpdateProjectDto } from './update-project.dto';

@Injectable()
export class UpdateProjectUseCase {
  constructor(
    @InjectRepository(Project) private readonly repo: Repository<Project>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache
  ) {}

  async execute(input: { id: number; dto: UpdateProjectDto }): Promise<Project> {
    const { id, dto } = input;
    const project = await requireProject(this.repo, id);
    const d = dto as any;
    if (d.name && d.name !== project.name) {
      const existing = await this.repo.findOne({ where: { name: d.name } });
      if (existing) throw new ConflictException('Project name already exists');
    }
    if ('tcPrefix' in d) {
      // Normalize empty string to null
      if (!d.tcPrefix) d.tcPrefix = null;
      if (d.tcPrefix && d.tcPrefix !== project.tcPrefix) {
        const prefixConflict = await this.repo.findOne({ where: { tcPrefix: d.tcPrefix } });
        if (prefixConflict) throw new ConflictException(`Prefix "${d.tcPrefix}" is already in use`);
      }
    }
    if (d.slug) {
      project.slug = d.slug;
    } else if (d.name) {
      project.slug = slugify(d.name);
    }
    Object.assign(project, dto);
    const saved = await this.repo.save(project);
    await bumpProjectsGeneration(this.cache);
    return saved;
  }
}
