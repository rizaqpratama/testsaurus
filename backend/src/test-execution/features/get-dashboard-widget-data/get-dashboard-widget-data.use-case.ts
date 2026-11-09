import { Injectable } from '@nestjs/common';
import type { DashboardWidget } from '@testsaurus/shared';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { WidgetRegistry } from '../../domain/dashboards/widget.registry';

@Injectable()
export class GetDashboardWidgetDataUseCase {
  constructor(private readonly registry: WidgetRegistry) {}

  /** Evaluate a batch of widgets; each metric enforces its own scopes and limits. */
  execute(input: { projectId: number; access: DashboardAccess; widgets: DashboardWidget[] }) {
    return this.registry.batch(input.widgets, input.projectId, input.access);
  }
}
