import { Injectable } from '@nestjs/common';
import { DashboardAutomationSelections } from '../../domain/dashboard-automation-selections';

@Injectable()
export class ListDashboardAutomationTestRunsUseCase {
  constructor(private readonly selections: DashboardAutomationSelections) {}

  execute(input: { projectId: number }) {
    return this.selections.list(input.projectId);
  }
}
