import { Injectable, NotFoundException, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Tag } from './tag.entity';
import { CreateTagDto } from './dto/create-tag.dto';

@Injectable()
export class TagsService {
  constructor(
    @InjectRepository(Tag)
    private readonly repo: Repository<Tag>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  /**
   * Test case search matches on tag names and returns them as match reasons,
   * so renaming or deleting a tag has to invalidate cached result pages.
   * Mirrors `TestCasesService.bumpTcGeneration`, which owns the same key.
   */
  private async bumpTcGeneration(projectId: number): Promise<void> {
    await this.cache.set(`tc:gen:${projectId}`, Date.now(), 3_600_000);
  }

  async findByProject(projectId: number): Promise<Tag[]> {
    return this.repo.find({
      where: { projectId },
      order: { name: 'ASC' },
    });
  }

  async create(projectId: number, dto: CreateTagDto): Promise<Tag> {
    const tag = this.repo.create({ ...dto, projectId });
    const saved = await this.repo.save(tag);
    await this.bumpTcGeneration(projectId);
    return saved;
  }

  async update(id: number, dto: Partial<CreateTagDto>): Promise<Tag> {
    const tag = await this.repo.findOne({ where: { id } });
    if (!tag) throw new NotFoundException(`Tag #${id} not found`);
    Object.assign(tag, dto);
    const saved = await this.repo.save(tag);
    await this.bumpTcGeneration(saved.projectId);
    return saved;
  }

  async remove(id: number): Promise<void> {
    const tag = await this.repo.findOne({ where: { id } });
    if (!tag) throw new NotFoundException(`Tag #${id} not found`);
    const { projectId } = tag;
    await this.repo.remove(tag);
    await this.bumpTcGeneration(projectId);
  }
}
