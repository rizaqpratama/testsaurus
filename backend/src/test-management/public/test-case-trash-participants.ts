import { Injectable } from '@nestjs/common';
import type { TestCaseDeleteImpactCase, TestCaseTrashRemoval } from '@testsaurus/shared';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';

export type TrashReferencedRun = TestCaseDeleteImpactCase['runs'][number];

/** Execution data the Trash operations need; every method runs inside the caller's transaction scope. */
export interface TestCaseTrashParticipant {
  /** Runs that hold the cases in a result or in the next build, one entry per case and run. */
  referencedCases(
    scope: DatabaseTransactionScope | undefined,
    projectId: number,
    caseIds: number[],
  ): Promise<Array<{ testCaseId: number; run: TrashReferencedRun }>>;
  /** Takes the cases out of every run's next-execution scope, records what was removed and marks history items. */
  removeFromFutureScope(
    scope: DatabaseTransactionScope,
    projectId: number,
    caseIds: number[],
    trashBatchId: string,
  ): Promise<void>;
  /** Clears the history marker and returns the unreviewed removals; it never re-adds scope. */
  restoreCases(scope: DatabaseTransactionScope, caseIds: number[]): Promise<TestCaseTrashRemoval[]>;
  /** Run items keep their snapshot: they are stamped as purged before the cases are hard deleted. */
  purgeCases(scope: DatabaseTransactionScope, caseIds: number[]): Promise<void>;
}

/** Test Execution registers its participant from its own module; Management reads it by owner. */
@Injectable()
export class TestCaseTrashParticipants {
  private execution?: TestCaseTrashParticipant;

  registerExecution(execution: TestCaseTrashParticipant): void {
    if (this.execution) throw new Error('Execution Trash participant is already registered');
    this.execution = execution;
  }

  get executionParticipant(): TestCaseTrashParticipant {
    if (!this.execution) throw new Error('Execution Trash participant is not registered');
    return this.execution;
  }
}
