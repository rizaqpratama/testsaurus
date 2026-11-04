import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../../projects/project.entity';
import { TestSuite } from '../../../test-suites/test-suite.entity';
import { bumpProjectsGeneration, slugify } from '../../domain/project-rules';
import { CreateProjectDto } from './create-project.dto';

@Injectable()
export class CreateProjectUseCase {
  constructor(
    @InjectRepository(Project) private readonly repo: Repository<Project>,
    @InjectRepository(TestSuite) private readonly suiteRepo: Repository<TestSuite>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache
  ) {}

  async execute(input: { dto: CreateProjectDto }): Promise<Project> {
    const { dto } = input;
    const slug = dto.slug || slugify(dto.name);
    const existing = await this.repo.findOne({ where: [{ name: dto.name }, { slug }] });
    if (existing) throw new ConflictException('Project name or slug already exists');
    if (dto.tcPrefix) {
      const prefixConflict = await this.repo.findOne({ where: { tcPrefix: dto.tcPrefix } });
      if (prefixConflict) throw new ConflictException(`Prefix "${dto.tcPrefix}" is already in use`);
    }
    const project = this.repo.create({ ...dto, slug });
    const saved = await this.repo.save(project);

    // Auto-create default test suite for the project
    const defaultSuite = this.suiteRepo.create({
      name: 'Default TestSuite',
      description: 'Default test suite',
      projectId: saved.id,
      position: 0,
      isDefault: true,
    });
    await this.suiteRepo.save(defaultSuite);

    await bumpProjectsGeneration(this.cache);
    return saved;
  }
}
