import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestSuiteWorkflow } from '../../domain/test-suite-workflow.entity';
import { workflowDefinition } from '../../domain/workflow-definition';
import { CatalogWorkflow } from '../../public/execution-catalog.types';

@Injectable()
export class GetCatalogWorkflowsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  async execute(input: { ids: number[]; scope?: DatabaseTransactionScope }): Promise<CatalogWorkflow[]> {
    return this.transactions.within(input.scope, async () =>
      (await this.source.getRepository(TestSuiteWorkflow).find({ where: { id: In(input.ids) } })).map(workflowDefinition));
  }
}
