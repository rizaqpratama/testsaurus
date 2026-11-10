import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { collectDescendantFolderIds } from '../../domain/folder-descendants';
import { snapshotFolder } from '../../domain/folder-snapshot';
import { Folder } from '../../domain/folder.entity';
import { TestCase } from '../../domain/test-case.entity';
import { TestCaseTrasher } from '../../domain/trash/test-case-trasher';

@Injectable()
export class DeleteFolderUseCase {
  constructor(
    @InjectRepository(Folder) private readonly repo: Repository<Folder>,
    @InjectRepository(TestCase) private readonly testCaseRepo: Repository<TestCase>,
    private readonly trasher: TestCaseTrasher,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  /** `confirm` is required when a case below the folder is used by a test run. */
  async execute(input: { projectId: number; id: number; actor?: AuditActor; confirm?: string }): Promise<void> {
    const { projectId, id, actor = { id: null, sub: null }, confirm } = input;
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);

    const before = snapshotFolder(folder);
    const folderId = folder.id;
    const suiteId = folder.testSuiteId;

    const descendantIds = await collectDescendantFolderIds(this.repo, projectId, id);
    const subtreeIds = [id, ...descendantIds];

    const testCases = await this.testCaseRepo.find({
      where: { folderId: In(subtreeIds) },
      select: ['id'],
    });
    const testCaseIds = testCases.map((testCase) => testCase.id);

    if (testCaseIds.length > 0) {
      // Cases go to Trash (with their folder path) before the folders are removed;
      // the folderId FK is SET NULL so they survive the folder delete.
      await this.trasher.trash(projectId, testCaseIds, actor, confirm);
    }

    await this.repo.delete({ id: In(subtreeIds), projectId });

    await this.cache.del(`tree:${projectId}`);
    if (suiteId) {
      await this.cache.del(`tree:${projectId}:${suiteId}`);
    }
    this.auditLog?.log('Folder', folderId, projectId, 'deleted', actor, { before });
  }
}
