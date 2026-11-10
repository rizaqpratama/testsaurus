import { Injectable } from '@nestjs/common';
import type { SaveDashboard } from '@testsaurus/shared';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { DashboardRecords } from '../../domain/dashboards/dashboard-records';
import { WidgetRegistry } from '../../domain/dashboards/widget.registry';

@Injectable()
export class SaveDashboardUseCase {
  constructor(
    private readonly registry: WidgetRegistry,
    private readonly records: DashboardRecords,
  ) {}

  /** Atomically replace a dashboard's name and widgets; a stale revision is a conflict. */
  async execute(input: { projectId: number; id: number; access: DashboardAccess; changes: SaveDashboard }) {
    const { projectId, id, access: a, changes: save } = input;
    return this.records.edit(projectId, id, a, save.expectedRevision, async (d) => {
      await this.registry.validateSave(save.widgets, d.widgets, projectId, a);
      d.name = this.records.name(save.name);
      d.normalizedName = d.name.toLowerCase();
      d.widgets = save.widgets;
      return 0;
    });
  }
}
