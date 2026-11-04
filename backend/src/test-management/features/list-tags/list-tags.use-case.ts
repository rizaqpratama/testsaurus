import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from '../../../tags/tag.entity';

@Injectable()
export class ListTagsUseCase {
  constructor(@InjectRepository(Tag) private readonly repo: Repository<Tag>) {}

  async execute(input: { projectId: number }) {
    const { projectId } = input;
    return this.repo.find({
      where: { projectId },
      order: { name: 'ASC' },
    });
  }
}
