import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestCase } from '../../../test-cases/test-case.entity';
import { EXECUTION_SNAPSHOT_RELATIONS, executionDefinition } from '../../domain/execution-definition';
import { ExecutionTestDefinition } from '../../public/execution-catalog.types';

@Injectable()
export class GetExecutionDefinitionsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}

  async execute(input: { ids: number[]; snapshot?: boolean; scope?: DatabaseTransactionScope }): Promise<ExecutionTestDefinition[]> {
    return this.transactions.within(input.scope, async () => {
      const rows = await this.source.getRepository(TestCase).find({ where: { id: In(input.ids) }, ...(input.snapshot ? { relations: EXECUTION_SNAPSHOT_RELATIONS } : {}) });
      return rows.map(executionDefinition);
    });
  }
}
