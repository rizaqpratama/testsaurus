import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from '../../../tags/tag.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { UpdateTagDto } from './update-tag.dto';

@Injectable()
export class UpdateTagUseCase {
  constructor(@InjectRepository(Tag) private readonly repo: Repository<Tag>, @Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async execute(input: { id: number; dto: UpdateTagDto }) {
    const { id, dto } = input;
    const tag = await this.repo.findOne({ where: { id } });
    if (!tag) throw new NotFoundException(`Tag #${id} not found`);
    Object.assign(tag, dto);
    const saved = await this.repo.save(tag);
    await this.cache.set(`tc:gen:${saved.projectId}`, Date.now(), 3_600_000);
    return saved;
  }
}
