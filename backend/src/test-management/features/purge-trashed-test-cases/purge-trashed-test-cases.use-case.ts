import { Injectable } from '@nestjs/common';
import { AuditActor } from '../../../identity/public/audit-record';
import { TestCasePurge } from '../../domain/trash/test-case-purge';

@Injectable()
export class PurgeTrashedTestCasesUseCase {
  constructor(private readonly purge: TestCasePurge) {}

  execute(input: { projectId: number; ids: number[]; actor: AuditActor }): Promise<{ count: number }> {
    return this.purge.purge(input.projectId, input.ids, input.actor);
  }
}
