import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from '../../../tags/tag.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';

@Injectable()
export class DeleteTagUseCase {
  constructor(@InjectRepository(Tag) private readonly repo: Repository<Tag>, @Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async execute(input: { id: number }) {
    const { id } = input;
    const tag = await this.repo.findOne({ where: { id } });
    if (!tag) throw new NotFoundException(`Tag #${id} not found`);
    const { projectId } = tag;
    await this.repo.remove(tag);
    await this.cache.set(`tc:gen:${projectId}`, Date.now(), 3_600_000);
  }
}
