import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { DashboardRecords } from '../../domain/dashboards/dashboard-records';
import { Dashboard } from '../../domain/dashboards/dashboard.entity';
import { WidgetRegistry } from '../../domain/dashboards/widget.registry';

@Injectable()
export class CreateDashboardUseCase {
  constructor(
    private readonly db: DataSource,
    private readonly registry: WidgetRegistry,
    private readonly records: DashboardRecords,
  ) {}

  async execute(input: { projectId: number; access: DashboardAccess; name: unknown; sourceDashboardId?: number }) {
    const { projectId, access: a, name, sourceDashboardId: sourceId } = input;
    return this.db.transaction(async (em) => {
      await this.records.lock(projectId);
      if (
        (await em.count(Dashboard, {
          where: { projectId, ownerUserId: a.userId, kind: 'personal' },
        })) >= 20
      )
        throw new BadRequestException('Personal dashboard limit reached');
      const source = sourceId
        ? await this.records.find(em, projectId, sourceId, a)
        : null;
      if (source && source.schemaVersion !== 1)
        throw new BadRequestException('Unsupported dashboard schema');
      const permitted = source
        ? await this.registry.copy(source.widgets, projectId, a)
        : [];
      const trimmed = this.records.name(name);
      const d = em.create(Dashboard, {
        projectId,
        ownerUserId: a.userId,
        kind: 'personal',
        name: trimmed,
        normalizedName: trimmed.toLowerCase(),
        widgets: this.records.clone(permitted),
        revision: 1,
        schemaVersion: 1,
      });
      await this.records.unique(em, d);
      const saved = await em.save(d);
      return {
        ...this.records.present(saved, a),
        omittedWidgetCount: (source?.widgets.length ?? 0) - permitted.length,
      };
    });
  }
}
