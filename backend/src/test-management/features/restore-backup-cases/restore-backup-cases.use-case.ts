import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { normalizeNameLoose } from '../../../common/normalize-name';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestCase } from '../../domain/test-case.entity';
import { CatalogBackupCase, CatalogRestoreIds } from '../../public/catalog-backup.types';

@Injectable()
export class RestoreBackupCasesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; testCases: CatalogBackupCase[]; folderIds: CatalogRestoreIds; tagIds: CatalogRestoreIds; scope: DatabaseTransactionScope }): Promise<CatalogRestoreIds> {
    if (!input.scope) throw new Error('Catalog restore participation requires an active scope');
    return this.transactions.within(input.scope, async () => {
      const { projectId } = input;
      const folderMap = new Map(input.folderIds.map(({ sourceId, targetId }) => [sourceId, targetId]));
      const tagMap = new Map(input.tagIds.map(({ sourceId, targetId }) => [sourceId, targetId]));
      const testCaseMap = new Map<number, number>();
      for (const item of input.testCases) {
        const inserted = await this.source.getRepository(TestCase).insert({
          refId: item.refId, title: normalizeNameLoose(item.title), content: item.content, description: item.description ?? null, folderId: item.folderId ? folderMap.get(item.folderId) ?? null : null,
          // Bundles from before the sequence column restore as 0 and fall
          // back to the id tiebreak, i.e. creation order.
          projectId, status: item.status, priority: item.priority, isEmbedded: !!item.isEmbedded, sequence: item.sequence ?? 0,
        });
        const newId = Number(inserted.identifiers[0].id);
        testCaseMap.set(item.id, newId);
        for (const meta of item.metadata ?? []) {
          await this.source.query(`INSERT INTO test_case_metadata ("testCaseId", key, value) VALUES ($1, $2, $3)`, [newId, meta.key, meta.value]);
        }
        for (const oldTagId of item.tagIds ?? []) {
          const newTagId = tagMap.get(oldTagId);
          if (newTagId) await this.source.query(`INSERT INTO test_case_tags ("testCaseId", "tagId") VALUES ($1, $2)`, [newId, newTagId]);
        }
      }

      return [...testCaseMap].map(([sourceId, targetId]) => ({ sourceId, targetId }));
    });
  }
}
