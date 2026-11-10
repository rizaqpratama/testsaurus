import { BadRequestException, Injectable } from '@nestjs/common';
import type { } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { DashboardAutomationSelections } from '../../domain/dashboard-automation-selections';

@Injectable()
export class ReplaceDashboardAutomationTestRunsUseCase {
  constructor(private readonly selections: DashboardAutomationSelections) {}

  execute(input: { projectId: number; testRunIds: number[]; actor: AuditActor }) {
    const { projectId, testRunIds, actor } = input;
    if (new Set(testRunIds).size !== testRunIds.length) {
      throw new BadRequestException('testRunIds must not contain duplicates');
    }
    if (testRunIds.length > 50) throw new BadRequestException('At most 50 test runs can be measured');

    return this.selections.mutate(projectId, () => testRunIds, actor);
  }
}
