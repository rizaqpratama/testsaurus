import { Injectable } from '@nestjs/common';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { WidgetRegistry } from '../../domain/dashboards/widget.registry';

@Injectable()
export class ListDashboardWidgetCatalogUseCase {
  constructor(private readonly registry: WidgetRegistry) {}

  /** The metrics the caller's scopes permit, with their default widgets. */
  execute(input: { access: DashboardAccess }) {
    return this.registry.catalog(input.access);
  }
}
