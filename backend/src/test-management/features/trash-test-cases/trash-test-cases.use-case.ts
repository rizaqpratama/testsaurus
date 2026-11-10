import { Injectable } from '@nestjs/common';
import { AuditActor } from '../../../identity/public/audit-record';
import { TestCaseTrasher } from '../../domain/trash/test-case-trasher';

@Injectable()
export class TrashTestCasesUseCase {
  constructor(private readonly trasher: TestCaseTrasher) {}

  execute(input: { projectId: number; ids: number[]; folderIds: number[]; confirm?: string; actor: AuditActor }): Promise<{ trashBatchId: string; count: number }> {
    return this.trasher.trash(input.projectId, input.ids, input.actor, input.confirm, input.folderIds);
  }
}
