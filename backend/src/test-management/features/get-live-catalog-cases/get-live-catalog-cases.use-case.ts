import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Folder } from '../../domain/folder.entity';
import { TestCase } from '../../domain/test-case.entity';
import { LiveCatalogCase, LiveCatalogFolder } from '../../public/live-catalog.types';

function folderData(row: Folder | null): LiveCatalogFolder | null {
  if (!row) return null;
  return { id: row.id, name: row.name, description: row.description, background: row.background,
    projectId: row.projectId, testSuiteId: row.testSuiteId, parentId: row.parentId,
    position: row.position, createdAt: row.createdAt, updatedAt: row.updatedAt,
    ...(row.parent !== undefined ? { parent: folderData(row.parent) } : {}) };
}

@Injectable()
export class GetLiveCatalogCasesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  async execute(input: { ids: number[]; parentDepth?: 0 | 2; scope?: DatabaseTransactionScope }): Promise<LiveCatalogCase[]> {
    return this.transactions.within(input.scope, async () => {
      // Trashed sources stay readable: run items keep showing the case they were built from.
      const rows = await this.source.getRepository(TestCase).find({ where: { id: In(input.ids) }, withDeleted: true,
        relations: input.parentDepth === 2 ? ['folder', 'folder.parent', 'folder.parent.parent'] : ['folder'] });
      return rows.map(row => ({ id: row.id, refId: row.refId, title: row.title, content: row.content,
        description: row.description, folderId: row.folderId, projectId: row.projectId,
        status: row.status, priority: row.priority, automationTestCoverage: row.automationTestCoverage,
        isEmbedded: row.isEmbedded, sequence: row.sequence, createdAt: row.createdAt,
        updatedAt: row.updatedAt, folder: folderData(row.folder),
        deletedAt: row.deletedAt, deletedById: row.deletedById, deletedFolderPath: row.deletedFolderPath, trashBatchId: row.trashBatchId }));
    });
  }
}
