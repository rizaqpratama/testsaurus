import { Injectable, NotFoundException, Optional, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { In, Repository } from 'typeorm';
import { Folder } from './folder.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestCaseTrashService } from '../test-cases/test-case-trash.service';
import { CreateFolderDto } from './dto/create-folder.dto';
import { UpdateFolderDto } from './dto/update-folder.dto';
import { AuditLogService, AuditActor, computeDiff } from '../audit-log/audit-log.service';
import { normalizeName } from '../common/normalize-name';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';

function snapshotFolder(f: Folder): Record<string, any> {
  return {
    name: f.name,
    description: f.description ?? null,
    background: f.background ?? null,
    parentId: f.parentId ?? null,
    testSuiteId: f.testSuiteId,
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
  testSuiteId: number;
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
    @InjectRepository(TestSuite)
    private readonly suiteRepo: Repository<TestSuite>,
    @InjectRepository(TestCase)
    private readonly testCaseRepo: Repository<TestCase>,
    @InjectRepository(TestCaseMetadata)
    private readonly testCaseMetadataRepo: Repository<TestCaseMetadata>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly trashService?: TestCaseTrashService,
  ) {}

  async findTree(projectId: number, testSuiteId?: number): Promise<FolderNode[]> {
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

  async getTestCaseCountsByFolder(projectId: number): Promise<Record<number, number>> {
    const rows = await this.testCaseRepo
      .createQueryBuilder('tc')
      .select('tc.folderId', 'folderId')
      .addSelect('COUNT(*)', 'count')
      .where('tc.projectId = :projectId', { projectId })
      .andWhere('tc.folderId IS NOT NULL')
      .groupBy('tc.folderId')
      .getRawMany<{ folderId: number; count: string }>();

    const counts: Record<number, number> = {};
    for (const row of rows) {
      counts[row.folderId] = parseInt(row.count, 10);
    }
    return counts;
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
    // Resolved first so a blank name costs no lookups. The Cucumber import and
    // the AI chat tool already trim before calling in; this covers the HTTP path.
    const name = normalizeName(dto.name, 'Folder name');
    let testSuiteId = dto.testSuiteId;

    // If creating a subfolder without explicit suite, inherit from parent
    if (!testSuiteId && dto.parentId) {
      const parent = await this.repo.findOne({ where: { id: dto.parentId } });
      if (parent) {
        testSuiteId = parent.testSuiteId;
      }
    }

    // Fallback: if still no suite, use the project's default suite
    if (!testSuiteId) {
      const defaultSuite = await this.suiteRepo.findOne({ where: { projectId, isDefault: true } });
      if (defaultSuite) {
        testSuiteId = defaultSuite.id;
      }
    }

    const folder = this.repo.create({
      ...dto,
      name,
      projectId,
      testSuiteId,
      position: dto.position ?? 0,
    });
    const saved = await this.repo.save(folder);
    await this.cache.del(`tree:${projectId}`);
    if (saved.testSuiteId) {
      await this.cache.del(`tree:${projectId}:${saved.testSuiteId}`);
    }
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
    // Ahead of the diff below, so a rename that only changes surrounding
    // whitespace registers as no change and writes no audit entry.
    if (dto.name !== undefined) {
      dto = { ...dto, name: normalizeName(dto.name, 'Folder name') };
    }
    Object.assign(folder, dto);
    const saved = await this.repo.save(folder);
    await this.cache.del(`tree:${saved.projectId}`);
    if (before.testSuiteId) {
      await this.cache.del(`tree:${saved.projectId}:${before.testSuiteId}`);
    }
    if (saved.testSuiteId && saved.testSuiteId !== before.testSuiteId) {
      await this.cache.del(`tree:${saved.projectId}:${saved.testSuiteId}`);
    }
    const after = snapshotFolder(saved);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('Folder', saved.id, saved.projectId, 'updated', actor, { before, after, changes });
    }
    return saved;
  }

  /** Cases a folder delete would trash, for the typed-confirmation dialog. */
  async getDeleteImpact(projectId: number, id: number) {
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    const subtreeIds = [id, ...(await this.collectDescendantFolderIds(projectId, id))];
    const cases = await this.testCaseRepo.find({ where: { folderId: In(subtreeIds) }, select: ['id'] });
    return this.trashService!.getImpact(projectId, cases.map((testCase) => testCase.id), []);
  }

  async remove(projectId: number, id: number, actor: AuditActor = { id: null, sub: null }, confirm?: string): Promise<void> {
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    const before = snapshotFolder(folder);
    const folderId = folder.id;
    const suiteId = folder.testSuiteId;
    const descendantIds = await this.collectDescendantFolderIds(projectId, id);
    const subtreeIds = [id, ...descendantIds];

    const testCases = await this.testCaseRepo.find({
      where: { folderId: In(subtreeIds) },
      select: ['id'],
    });
    const testCaseIds = testCases.map((testCase) => testCase.id);

    if (testCaseIds.length > 0 && this.trashService) {
      // Cases go to Trash (with their folder path) before the folders are removed;
      // the folderId FK is SET NULL so they survive the folder delete.
      await this.trashService.trash(projectId, testCaseIds, actor, confirm);
    } else if (testCaseIds.length > 0) {
      await Promise.all(
        testCaseIds.map((testCaseId) => this.testCaseMetadataRepo.delete({ testCaseId })),
      );
      await this.testCaseRepo.delete(testCaseIds);
    }

    await this.repo.delete({ id: In(subtreeIds), projectId });
    await this.cache.del(`tree:${projectId}`);
    if (suiteId) {
      await this.cache.del(`tree:${projectId}:${suiteId}`);
    }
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

  private async collectDescendantFolderIds(projectId: number, rootId: number): Promise<number[]> {
    const folders = await this.repo.find({
      where: { projectId },
      select: ['id', 'parentId'],
    });
    const childrenByParent = new Map<number, number[]>();

    for (const folder of folders) {
      if (folder.parentId == null) continue;
      const existing = childrenByParent.get(folder.parentId) ?? [];
      existing.push(folder.id);
      childrenByParent.set(folder.parentId, existing);
    }

    const descendants: number[] = [];
    const queue = [...(childrenByParent.get(rootId) ?? [])];

    while (queue.length > 0) {
      const current = queue.shift()!;
      descendants.push(current);
      const children = childrenByParent.get(current);
      if (children?.length) {
        queue.push(...children);
      }
    }

    return descendants;
  }
}
