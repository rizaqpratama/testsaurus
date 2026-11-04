import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Folder } from '../../../folders/folder.entity';
import { FolderNode } from '../../public/folder-catalog.types';


@Injectable()
export class ListFoldersUseCase {
  constructor(
    @InjectRepository(Folder) private readonly repo: Repository<Folder>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache
  ) {}

  async execute(input: { projectId: number; testSuiteId?: number }): Promise<FolderNode[]> {
    const { projectId, testSuiteId } = input;
    const cacheKey = testSuiteId ? `tree:${projectId}:${testSuiteId}` : `tree:${projectId}`;
    const hit = await this.cache.get<FolderNode[]>(cacheKey);
    if (hit) return hit;
    const where: any = { projectId };
    if (testSuiteId) {
      where.testSuiteId = testSuiteId;
    }
    const folders = await this.repo.find({
      where,
      order: { position: 'ASC', name: 'ASC' },
    });
    const result = this.buildTree(folders);
    await this.cache.set(cacheKey, result, 600_000);
    return result;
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
