import { BadRequestException, Injectable } from '@nestjs/common';
import type { } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { DashboardAutomationSelections } from '../../domain/dashboard-automation-selections';

@Injectable()
export class UpdateDashboardAutomationTestRunsUseCase {
  constructor(private readonly selections: DashboardAutomationSelections) {}

  execute(input: { projectId: number; addTestRunIds: number[]; removeTestRunIds: number[]; actor: AuditActor }) {
    const { projectId, addTestRunIds, removeTestRunIds, actor } = input;
    if (addTestRunIds.some((id) => removeTestRunIds.includes(id))) {
      throw new BadRequestException('A test run cannot be both added and removed');
    }
    return this.selections.mutate(projectId, (before) => [
      ...before.filter((id) => !removeTestRunIds.includes(id)),
      ...addTestRunIds.filter((id) => !before.includes(id)),
    ], actor, [...addTestRunIds, ...removeTestRunIds]);
  }
}
