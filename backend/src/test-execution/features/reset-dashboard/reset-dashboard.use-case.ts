import { BadRequestException, Injectable } from '@nestjs/common';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { DashboardRecords } from '../../domain/dashboards/dashboard-records';
import { WidgetRegistry } from '../../domain/dashboards/widget.registry';

@Injectable()
export class ResetDashboardUseCase {
  constructor(
    private readonly registry: WidgetRegistry,
    private readonly records: DashboardRecords,
  ) {}

  /** A personal dashboard resets to what the caller may see of the shared default; the shared default resets to the released starters. */
  async execute(input: { projectId: number; id: number; access: DashboardAccess; expectedRevision: number }) {
    const { projectId, id, access: a, expectedRevision } = input;
    return this.records.edit(projectId, id, a, expectedRevision, async (d, em) => {
      const source =
        d.kind === 'personal'
          ? await this.records.ensureDefault(em, projectId)
          : null;
      if (source && source.schemaVersion !== 1)
        throw new BadRequestException('Unsupported default schema');
      const permitted = source
        ? await this.registry.copy(source.widgets, projectId, a)
        : this.registry.starterWidgets();
      if (!source) await this.registry.validateSave(permitted, [], projectId, a);
      d.widgets = this.records.clone(permitted);
      return (source?.widgets.length ?? 0) - permitted.length;
    });
  }
}
