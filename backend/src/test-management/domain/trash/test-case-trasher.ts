import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { ConflictException, Inject, Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource, In } from 'typeorm';
import { isDeleteConfirmed } from '@testsaurus/shared';
import { AuditActor } from '../../../identity/public/audit-record';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestCaseTrashParticipants } from '../../public/test-case-trash-participants';
import { Folder } from '../folder.entity';
import { TestCase } from '../test-case.entity';
import { invalidateTrashCaches } from './trash-cache';
import { TestCaseTrashImpact } from './test-case-trash-impact';
import { TrashSelection } from './trash-selection';

/** Moves cases (and whole folders) to Trash. Shared by the trash, delete-test-case and delete-folder slices. */
@Injectable()
export class TestCaseTrasher {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly participants: TestCaseTrashParticipants,
    private readonly selection: TrashSelection,
    private readonly impact: TestCaseTrashImpact,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  /**
   * Moves cases to Trash. When any selected case is referenced by a run (or is
   * an embedded scenario other cases call) the caller must echo `confirm` — the
   * refId for a single case, the count of referenced cases otherwise. The check
   * runs inside the same transaction as the write so a case added to a run after
   * the dialog opened cannot slip through.
   */
  async trash(
    projectId: number,
    ids: number[],
    actor: AuditActor,
    confirm?: string,
    folderIds: number[] = [],
  ): Promise<{ trashBatchId: string; count: number }> {
    const trashBatchId = randomUUID();
    const touchedSuites = new Set<number>();
    const trashedCases: TestCase[] = [];
    const deletedFolders: { id: number; name: string }[] = [];

    await this.dataSource.transaction(async (em) => {
      const { caseIds: unique, subtreeFolderIds } = await this.selection.expand(em, projectId, ids, folderIds);
      const cases = await this.selection.loadLiveCases(em, projectId, unique);
      const assessed = await this.impact.describe(em, projectId, cases);
      if (!isDeleteConfirmed(assessed.confirmationRequired, confirm)) {
        throw new ConflictException({
          code: 'DELETE_CONFIRMATION_REQUIRED',
          message: 'These test cases are used by test runs. Type the confirmation value to delete them.',
          impact: assessed,
        });
      }

      // One UPDATE per distinct folder, not per case: every case in a folder
      // shares the same stored path, so a folder of thousands is a handful of queries.
      const now = new Date();
      const paths = await this.selection.captureFolderPaths(em, projectId, cases.map((testCase) => testCase.folderId));
      const idsByFolder = new Map<number | null, number[]>();
      for (const testCase of cases) {
        const group = idsByFolder.get(testCase.folderId) ?? [];
        group.push(testCase.id);
        idsByFolder.set(testCase.folderId, group);
      }
      for (const [folderId, groupIds] of idsByFolder) {
        const folderPath = folderId == null ? null : paths.get(folderId) ?? null;
        if (folderPath) touchedSuites.add(folderPath.suiteId);
        await em.update(TestCase, { id: In(groupIds) }, {
          deletedAt: now,
          deletedById: actor.id,
          trashBatchId,
          deletedFolderPath: folderPath ? JSON.stringify(folderPath) : null,
        });
      }

      if (unique.length) {
        await this.participants.executionParticipant.removeFromFutureScope(this.transactions.current()!, projectId, unique, trashBatchId);
      }
      trashedCases.push(...cases);

      // Folders go last: the cases above already carry their folder path and the
      // folderId FK is SET NULL, so removing the folders cannot touch them.
      if (subtreeFolderIds.length) {
        const folders = await em.find(Folder, { where: { id: In(subtreeFolderIds), projectId } });
        for (const folder of folders) {
          touchedSuites.add(folder.testSuiteId);
          deletedFolders.push({ id: folder.id, name: folder.name });
        }
        await em.delete(Folder, { id: In(subtreeFolderIds), projectId });
      }
    });

    await invalidateTrashCaches(this.cache, projectId, touchedSuites);
    for (const folder of deletedFolders) {
      this.auditLog?.log('Folder', folder.id, projectId, 'deleted', actor, { before: { name: folder.name }, trashBatchId });
    }
    for (const testCase of trashedCases) {
      this.auditLog?.log('TestCase', testCase.id, projectId, 'trashed', actor, { trashBatchId, refId: testCase.refId, title: testCase.title });
    }
    return { trashBatchId, count: trashedCases.length };
  }
}
