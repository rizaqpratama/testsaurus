import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Folder } from '../../domain/folder.entity';
import { Tag } from '../../domain/tag.entity';
import { TestCase } from '../../domain/test-case.entity';
import { CatalogBackupData } from '../../public/catalog-backup.types';

@Injectable()
export class ExportBackupCatalogUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; scope?: DatabaseTransactionScope }): Promise<CatalogBackupData> {
    return this.transactions.within(input.scope, async () => {
      const { projectId } = input;
      const [folders, tags, cases] = await Promise.all([
        this.source.getRepository(Folder).find({ where: { projectId }, order: { position: 'ASC', createdAt: 'ASC' } }),
        this.source.getRepository(Tag).find({ where: { projectId } }),
        this.source.getRepository(TestCase).find({ where: { projectId }, relations: ['metadata', 'tags'], order: { createdAt: 'ASC' } }),
      ]);
      return {
        folders: folders.map(item => ({ id: item.id, name: item.name, description: item.description, background: item.background, parentId: item.parentId, position: item.position })),
        tags: tags.map(item => ({ id: item.id, name: item.name, color: item.color })),
        testCases: cases.map(item => ({
          id: item.id, refId: item.refId, title: item.title, content: item.content,
          description: item.description ?? null, folderId: item.folderId, status: item.status, priority: item.priority,
          isEmbedded: item.isEmbedded, sequence: item.sequence, metadata: (item.metadata ?? []).map(({ key, value }) => ({ key, value })),
          tagIds: (item.tags ?? []).map(tag => tag.id)
        })),
      };
    });
  }
}
