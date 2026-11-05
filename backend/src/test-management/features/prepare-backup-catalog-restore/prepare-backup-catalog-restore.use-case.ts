import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { normalizeNameLoose } from '../../../common/normalize-name';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Folder } from '../../domain/folder.entity';
import { Tag } from '../../domain/tag.entity';
import { TestSuite } from '../../domain/test-suite.entity';
import { CatalogBackupFolder, CatalogBackupTag, CatalogRestorePreparation } from '../../public/catalog-backup.types';

@Injectable()
export class PrepareBackupCatalogRestoreUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; folders: CatalogBackupFolder[]; tags: CatalogBackupTag[]; scope: DatabaseTransactionScope }): Promise<CatalogRestorePreparation> {
    if (!input.scope) throw new Error('Catalog restore participation requires an active scope');
    return this.transactions.within(input.scope, async () => {
      const { projectId } = input;
      const repo = this.source.getRepository(TestSuite);
      const existing = (await repo.findOne({ where: { projectId, isDefault: true } }))
        ?? (await repo.findOne({ where: { projectId }, order: { position: 'ASC', id: 'ASC' } }));
      const testSuiteId = existing ? existing.id : Number((await repo.insert({
        name: 'Default TestSuite', description: 'Default test suite', projectId, position: 0, isDefault: true,
      })).identifiers[0].id);
      const folderMap = new Map<number, number>();
      for (const item of input.folders) {
        const inserted = await this.source.getRepository(Folder).insert({
          // Restores insert straight past the services, so the trim that
          // create/update apply has to be repeated here or an older bundle
          // reintroduces whitespace. Loose variant: a bundle is stored data,
          // not user input, and one blank name must not fail a whole restore.
          name: normalizeNameLoose(item.name), description: item.description, background: item.background,
          projectId, testSuiteId, parentId: item.parentId ? folderMap.get(item.parentId) ?? null : null, position: item.position,
        });
        folderMap.set(item.id, Number(inserted.identifiers[0].id));
      }

      const tagMap = new Map<number, number>();
      for (const item of input.tags) {
        const inserted = await this.source.getRepository(Tag).insert({ name: item.name, projectId, color: item.color });
        tagMap.set(item.id, Number(inserted.identifiers[0].id));
      }

      return {
        testSuiteId, folderIds: [...folderMap].map(([sourceId, targetId]) => ({ sourceId, targetId })),
        tagIds: [...tagMap].map(([sourceId, targetId]) => ({ sourceId, targetId }))
      };
    });
  }
}
