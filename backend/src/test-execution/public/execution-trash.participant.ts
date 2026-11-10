import { Inject, Injectable } from '@nestjs/common';
import type { TestCaseTrashRemoval } from '@testsaurus/shared';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { TestCaseTrashParticipant, TrashReferencedRun } from '../../test-management/public/test-case-trash-participants';
import { TrashScope } from '../domain/trash-scope';

/** Registered with Test Management's Trash registry from the Execution module. */
@Injectable()
export class ExecutionTrashParticipant implements TestCaseTrashParticipant {
  constructor(
    private readonly scope: TrashScope,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
  ) {}

  referencedCases(scope: DatabaseTransactionScope | undefined, projectId: number, caseIds: number[]): Promise<Array<{ testCaseId: number; run: TrashReferencedRun }>> {
    return this.transactions.within(scope, () => this.scope.referencedCases(projectId, caseIds));
  }

  removeFromFutureScope(scope: DatabaseTransactionScope, projectId: number, caseIds: number[], trashBatchId: string): Promise<void> {
    return this.transactions.within(scope, () => this.scope.removeFromFutureScope(projectId, caseIds, trashBatchId));
  }

  restoreCases(scope: DatabaseTransactionScope, caseIds: number[]): Promise<TestCaseTrashRemoval[]> {
    return this.transactions.within(scope, () => this.scope.restoreCases(caseIds));
  }

  purgeCases(scope: DatabaseTransactionScope, caseIds: number[]): Promise<void> {
    return this.transactions.within(scope, () => this.scope.purgeCases(caseIds));
  }
}
