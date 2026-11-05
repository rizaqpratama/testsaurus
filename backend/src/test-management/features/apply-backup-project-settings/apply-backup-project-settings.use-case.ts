import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Project } from '../../domain/project.entity';
import { CatalogProjectRestoreSettings } from '../../public/catalog-backup.types';

@Injectable()
export class ApplyBackupProjectSettingsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; settings: CatalogProjectRestoreSettings; scope: DatabaseTransactionScope }): Promise<void> {
    if (!input.scope) throw new Error('Catalog restore participation requires an active scope');
    return this.transactions.within(input.scope, async () => {
      const item = input.settings;
      const target = await this.source.getRepository(Project).findOneByOrFail({ id: input.projectId });
      await this.source.getRepository(Project).update(input.projectId, {
        // Restoring into a different project must retain its unique URL and
        // test-case identity prefixes. Same-project restore naturally keeps the
        // source values because target and backup refer to the same project.
        name: item.name, slug: target.slug,
        description: item.description, color: item.color, tcPrefix: target.tcPrefix, nextRefNumber: item.nextRefNumber
      });
    });
  }
}
