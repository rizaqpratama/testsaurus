import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Project } from '../../../projects/project.entity';
import { ProjectDispatchConfiguration } from '../../public/execution-catalog.types';

@Injectable()
export class GetProjectDispatchConfigurationUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { projectId: number; scope?: DatabaseTransactionScope }): Promise<ProjectDispatchConfiguration | null> {
    return this.transactions.within(input.scope, async () => {
      const row = await this.source.getRepository(Project).findOne({ where: { id: input.projectId } });
      return row ? { id: row.id, githubRepoOwner: row.githubRepoOwner } : null;
    });
  }
}
