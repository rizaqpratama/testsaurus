import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestSuiteWorkflow } from '../../../test-suites/test-suite-workflow.entity';
import { workflowDefinition } from '../../domain/workflow-definition';
import { CatalogWorkflow } from '../../public/execution-catalog.types';

@Injectable()
export class ResolveSuiteWorkflowUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { id: number; suiteId?: number; scope?: DatabaseTransactionScope }): Promise<CatalogWorkflow | null> {
    return this.transactions.within(input.scope, async () => {
      const row = await this.source.getRepository(TestSuiteWorkflow).findOne({ where: { id: input.id, ...(input.suiteId !== undefined ? { suiteId: input.suiteId } : {}) } });
      return row ? workflowDefinition(row) : null;
    });
  }
}
