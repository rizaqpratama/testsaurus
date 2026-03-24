import { Injectable, NotFoundException, Optional, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Repository } from 'typeorm';
import { Folder } from './folder.entity';
import { CreateFolderDto } from './dto/create-folder.dto';
import { UpdateFolderDto } from './dto/update-folder.dto';
import { AuditLogService, AuditActor, computeDiff } from '../audit-log/audit-log.service';

function snapshotFolder(f: Folder): Record<string, any> {
  return {
    name: f.name,
    description: f.description ?? null,
    background: f.background ?? null,
    parentId: f.parentId ?? null,
    position: f.position,
    projectId: f.projectId,
  };
}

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
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async findTree(projectId: number): Promise<FolderNode[]> {
    const cacheKey = `tree:${projectId}`;
    const hit = await this.cache.get<FolderNode[]>(cacheKey);
    if (hit) return hit;
    const folders = await this.repo.find({
      where: { projectId },
      order: { position: 'ASC', name: 'ASC' },
    });
    const result = this.buildTree(folders);
    await this.cache.set(cacheKey, result, 600_000);
    return result;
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

  async create(projectId: number, dto: CreateFolderDto, actor: AuditActor = { id: null, sub: null }): Promise<Folder> {
    const folder = this.repo.create({
      ...dto,
      projectId,
      position: dto.position ?? 0,
    });
    const saved = await this.repo.save(folder);
    await this.cache.del(`tree:${projectId}`);
    this.auditLog?.log('Folder', saved.id, saved.projectId, 'created', actor, { after: snapshotFolder(saved) });
    return saved;
  }

  async update(
    projectId: number,
    id: number,
    dto: UpdateFolderDto,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<Folder> {
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    const before = snapshotFolder(folder);
    Object.assign(folder, dto);
    const saved = await this.repo.save(folder);
    await this.cache.del(`tree:${saved.projectId}`);
    const after = snapshotFolder(saved);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('Folder', saved.id, saved.projectId, 'updated', actor, { before, after, changes });
    }
    return saved;
  }

  async remove(projectId: number, id: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    const before = snapshotFolder(folder);
    const folderId = folder.id;
    await this.repo.remove(folder);
    await this.cache.del(`tree:${projectId}`);
    this.auditLog?.log('Folder', folderId, projectId, 'deleted', actor, { before });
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
