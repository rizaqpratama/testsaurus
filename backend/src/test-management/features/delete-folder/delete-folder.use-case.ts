import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { snapshotFolder } from '../../domain/folder-snapshot';
import { Folder } from '../../domain/folder.entity';
import { TestCaseMetadata } from '../../domain/test-case-metadata.entity';
import { TestCase } from '../../domain/test-case.entity';


@Injectable()
export class DeleteFolderUseCase {
  constructor(
    @InjectRepository(Folder) private readonly repo: Repository<Folder>,
    @InjectRepository(TestCase) private readonly testCaseRepo: Repository<TestCase>,
    @InjectRepository(TestCaseMetadata) private readonly testCaseMetadataRepo: Repository<TestCaseMetadata>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  async execute(input: { projectId: number; id: number; actor?: AuditActor }): Promise<void> {
    const { projectId, id, actor = { id: null, sub: null } } = input;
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

    if (testCaseIds.length > 0) {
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
