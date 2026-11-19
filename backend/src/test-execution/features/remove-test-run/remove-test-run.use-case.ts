import { Injectable } from '@nestjs/common';
import type { } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { TestRunRemoval } from '../../domain/test-run-removal';

@Injectable()
export class RemoveTestRunUseCase {
  constructor(private readonly removal: TestRunRemoval) {}

  execute(input: { id: number; actor?: AuditActor }): Promise<void> {
    const { id, actor = { id: null, sub: null } } = input;
    return this.removal.remove(id, actor);
  }
}
