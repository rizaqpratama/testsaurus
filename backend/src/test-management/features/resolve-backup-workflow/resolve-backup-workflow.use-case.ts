import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestSuiteWorkflow } from '../../domain/test-suite-workflow.entity';
import { workflowDefinition } from '../../domain/workflow-definition';
import { CatalogWorkflow } from '../../public/execution-catalog.types';

@Injectable()
export class ResolveBackupWorkflowUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { suiteId: number; workflowFile?: string; workflowName?: string; scope: DatabaseTransactionScope }): Promise<CatalogWorkflow | null> {
    if (!input.scope) throw new Error('Catalog restore participation requires an active scope');
    return this.transactions.within(input.scope, async () => {
      const where = [input.workflowFile ? { suiteId: input.suiteId, workflowFile: input.workflowFile } : null,
      input.workflowName ? { suiteId: input.suiteId, name: input.workflowName } : null].filter(Boolean);
      if (!where.length) return null;
      const row = await this.source.getRepository(TestSuiteWorkflow).findOne({ where, order: { isDefault: 'DESC' } });
      return row ? workflowDefinition(row) : null;
    });
  }
}
