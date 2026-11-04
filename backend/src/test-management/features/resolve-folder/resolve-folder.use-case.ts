import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Folder } from '../../../folders/folder.entity';


@Injectable()
export class ResolveFolderUseCase {
  constructor(
    @InjectRepository(Folder) private readonly repo: Repository<Folder>
  ) {}

  async execute(input: { id: number }): Promise<Folder> {
    const { id } = input;
    const folder = await this.repo.findOne({ where: { id } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    return folder;
  }
}
