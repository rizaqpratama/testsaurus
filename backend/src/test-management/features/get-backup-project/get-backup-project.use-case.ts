import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Project } from '../../domain/project.entity';
import { CatalogBackupProject } from '../../public/catalog-backup.types';

@Injectable()
export class GetBackupProjectUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { projectId: number; scope?: DatabaseTransactionScope }): Promise<CatalogBackupProject | null> {
    return this.transactions.within(input.scope, async () => {
      const row = await this.source.getRepository(Project).findOne({ where: { id: input.projectId } });
      return row ? {
        id: row.id, name: row.name, slug: row.slug, description: row.description,
        color: row.color, tcPrefix: row.tcPrefix, nextRefNumber: row.nextRefNumber, githubRepoOwner: row.githubRepoOwner
      } : null;
    });
  }
}
