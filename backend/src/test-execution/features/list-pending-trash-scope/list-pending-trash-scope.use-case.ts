import { Injectable } from '@nestjs/common';
import type { TestCaseTrashRemoval } from '@testsaurus/shared';
import { TrashScope } from '../../domain/trash-scope';

@Injectable()
export class ListPendingTrashScopeUseCase {
  constructor(private readonly scope: TrashScope) {}

  execute(input: { projectId: number; caseIds: number[] }): Promise<TestCaseTrashRemoval[]> {
    return this.scope.pendingScope(input.projectId, input.caseIds);
  }
}
