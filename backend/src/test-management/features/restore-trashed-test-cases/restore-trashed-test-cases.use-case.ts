import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import type { TestCaseRestoreResult } from '@testsaurus/shared';
import { AuditActor } from '../../../identity/public/audit-record';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Folder } from '../../domain/folder.entity';
import { TestCase } from '../../domain/test-case.entity';
import { invalidateTrashCaches } from '../../domain/trash/trash-cache';
import { parseFolderPath } from '../../domain/trash/trash-folder-path';
import { TestCaseTrashParticipants } from '../../public/test-case-trash-participants';

@Injectable()
export class RestoreTrashedTestCasesUseCase {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly participants: TestCaseTrashParticipants,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { projectId: number; target: { ids?: number[]; batchId?: string }; actor: AuditActor }): Promise<TestCaseRestoreResult> {
    const { projectId, target, actor } = input;
    const result: TestCaseRestoreResult = { restored: [], pendingScope: [] };
    const touchedSuites = new Set<number>();

    await this.dataSource.transaction(async (em) => {
      const where = target.batchId
        ? { projectId, trashBatchId: target.batchId }
        : { projectId, id: In(target.ids ?? []) };
      const trashed = (await em.find(TestCase, { where, withDeleted: true })).filter((c) => c.deletedAt != null);
      if (!trashed.length) throw new NotFoundException('No matching test cases in Trash');

      // Cases deleted from the same folder share one stored location, so resolve
      // (and possibly rebuild) it once per group and update the group in one query.
      const groups = new Map<string, TestCase[]>();
      for (const testCase of trashed) {
        const key = `${testCase.folderId ?? ''}|${testCase.deletedFolderPath ?? ''}`;
        groups.set(key, [...(groups.get(key) ?? []), testCase]);
      }
      for (const group of groups.values()) {
        const { folderId, folderResult } = await this.resolveRestoreFolder(em, projectId, group[0]);
        if (folderId != null) {
          const folder = await em.findOne(Folder, { where: { id: folderId } });
          if (folder) touchedSuites.add(folder.testSuiteId);
        }
        await em.update(
          TestCase,
          { id: In(group.map((testCase) => testCase.id)) },
          { deletedAt: null, deletedById: null, deletedFolderPath: null, trashBatchId: null, folderId },
        );
        for (const testCase of group) {
          result.restored.push({ id: testCase.id, refId: testCase.refId, title: testCase.title, folderResult });
        }
      }
      const ids = trashed.map((c) => c.id);
      result.pendingScope = await this.participants.executionParticipant.restoreCases(this.transactions.current()!, ids);
    });

    await invalidateTrashCaches(this.cache, projectId, touchedSuites);
    for (const restored of result.restored) {
      this.auditLog?.log('TestCase', restored.id, projectId, 'restored', actor, { refId: restored.refId, folderResult: restored.folderResult });
    }
    return result;
  }

  private async resolveRestoreFolder(
    em: EntityManager,
    projectId: number,
    testCase: TestCase,
  ): Promise<{ folderId: number | null; folderResult: 'original' | 'recreated' | 'root' }> {
    if (testCase.folderId != null && (await em.exists(Folder, { where: { id: testCase.folderId, projectId } }))) {
      return { folderId: testCase.folderId, folderResult: 'original' };
    }
    const stored = parseFolderPath(testCase.deletedFolderPath);
    if (!stored || !stored.names.length) return { folderId: null, folderResult: 'root' };
    const [suite] = await em.query('SELECT id FROM test_suites WHERE id = $1 AND "projectId" = $2', [stored.suiteId, projectId]);
    if (!suite) return { folderId: null, folderResult: 'root' };

    let parentId: number | null = null;
    for (const name of stored.names) {
      const existing: Folder | null = await em
        .createQueryBuilder(Folder, 'f')
        .where('f.projectId = :projectId AND f.testSuiteId = :suiteId AND f.name = :name', { projectId, suiteId: stored.suiteId, name })
        .andWhere(parentId == null ? 'f.parentId IS NULL' : 'f.parentId = :parentId', { parentId })
        .getOne();
      if (existing) {
        parentId = existing.id;
        continue;
      }
      const [{ next }] = await em.query(
        'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM folders WHERE "testSuiteId" = $1 AND "parentId" IS NOT DISTINCT FROM $2',
        [stored.suiteId, parentId],
      );
      const created: Folder = await em.save(Folder, em.create(Folder, { name, projectId, testSuiteId: stored.suiteId, parentId: parentId as number, position: Number(next) }));
      parentId = created.id;
    }
    return { folderId: parentId, folderResult: 'recreated' };
  }
}
