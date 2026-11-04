import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestSuiteWorkflow } from '../../../test-suites/test-suite-workflow.entity';
import { workflowDefinition } from '../../domain/workflow-definition';
import { CatalogWorkflow } from '../../public/execution-catalog.types';

@Injectable()
export class GetSuiteDispatchWorkflowsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { suiteId: number }): Promise<CatalogWorkflow[]> {
    return this.transactions.within(undefined, async () => {
      const rows = await this.source.getRepository(TestSuiteWorkflow).find({ where: { suiteId: input.suiteId }, order: { isDefault: 'DESC', name: 'ASC' } });
      return rows.map(workflowDefinition);
    });
  }
}
