import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Folder } from '../../../folders/folder.entity';


@Injectable()
export class GetFolderUseCase {
  constructor(
    @InjectRepository(Folder) private readonly repo: Repository<Folder>
  ) {}

  async execute(input: { projectId: number; id: number }): Promise<Folder> {
    const { projectId, id } = input;
    const folder = await this.repo.findOne({
      where: { id, projectId },
      relations: ['parent', 'children'],
    });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    return folder;
  }
}
