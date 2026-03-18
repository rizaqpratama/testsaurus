import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Folder } from './folder.entity';
import { CreateFolderDto } from './dto/create-folder.dto';
import { UpdateFolderDto } from './dto/update-folder.dto';

export interface FolderNode {
  id: number;
  name: string;
  description?: string;
  background?: string;
  projectId: number;
  parentId: number | null;
  position: number;
  children: FolderNode[];
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FoldersService {
  constructor(
    @InjectRepository(Folder)
    private readonly repo: Repository<Folder>,
  ) {}

  async findTree(projectId: number): Promise<FolderNode[]> {
    const folders = await this.repo.find({
      where: { projectId },
      order: { position: 'ASC', name: 'ASC' },
    });
    return this.buildTree(folders);
  }

  async findOne(id: number): Promise<Folder> {
    const folder = await this.repo.findOne({ where: { id } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    return folder;
  }

  async findOneWithRelations(projectId: number, id: number): Promise<Folder> {
    const folder = await this.repo.findOne({
      where: { id, projectId },
      relations: ['parent', 'children'],
    });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    return folder;
  }

  async create(projectId: number, dto: CreateFolderDto): Promise<Folder> {
    const folder = this.repo.create({
      ...dto,
      projectId,
      position: dto.position ?? 0,
    });
    return this.repo.save(folder);
  }

  async update(
    projectId: number,
    id: number,
    dto: UpdateFolderDto,
  ): Promise<Folder> {
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    Object.assign(folder, dto);
    return this.repo.save(folder);
  }

  async remove(projectId: number, id: number): Promise<void> {
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    await this.repo.remove(folder);
  }

  private buildTree(folders: Folder[]): FolderNode[] {
    const map = new Map<number, FolderNode>();
    const roots: FolderNode[] = [];

    for (const f of folders) {
      map.set(f.id, { ...f, children: [] });
    }

    for (const node of map.values()) {
      if (node.parentId) {
        const parent = map.get(node.parentId);
        if (parent) parent.children.push(node);
        else roots.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }
}
