import { Injectable, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from '../../../tags/tag.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { CreateTagDto } from './create-tag.dto';

@Injectable()
export class CreateTagUseCase {
  constructor(@InjectRepository(Tag) private readonly repo: Repository<Tag>, @Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async execute(input: { projectId: number; dto: CreateTagDto }) {
    const { projectId, dto } = input;
    const tag = this.repo.create({ ...dto, projectId });
    const saved = await this.repo.save(tag);
    await this.cache.set(`tc:gen:${projectId}`, Date.now(), 3_600_000);
    return saved;
  }
}
