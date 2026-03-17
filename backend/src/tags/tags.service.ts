import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from './tag.entity';
import { CreateTagDto } from './dto/create-tag.dto';

@Injectable()
export class TagsService {
  constructor(
    @InjectRepository(Tag)
    private readonly repo: Repository<Tag>,
  ) {}

  async findByProject(projectId: number): Promise<Tag[]> {
    return this.repo.find({
      where: { projectId },
      order: { name: 'ASC' },
    });
  }

  async create(projectId: number, dto: CreateTagDto): Promise<Tag> {
    const tag = this.repo.create({ ...dto, projectId });
    return this.repo.save(tag);
  }

  async update(id: number, dto: Partial<CreateTagDto>): Promise<Tag> {
    const tag = await this.repo.findOne({ where: { id } });
    if (!tag) throw new NotFoundException(`Tag #${id} not found`);
    Object.assign(tag, dto);
    return this.repo.save(tag);
  }

  async remove(id: number): Promise<void> {
    const tag = await this.repo.findOne({ where: { id } });
    if (!tag) throw new NotFoundException(`Tag #${id} not found`);
    await this.repo.remove(tag);
  }
}
