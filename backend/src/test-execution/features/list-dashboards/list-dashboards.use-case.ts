import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { DashboardRecords } from '../../domain/dashboards/dashboard-records';
import { Dashboard, DashboardPreference } from '../../domain/dashboards/dashboard.entity';

@Injectable()
export class ListDashboardsUseCase {
  constructor(
    private readonly db: DataSource,
    private readonly records: DashboardRecords,
  ) {}

  async execute(input: { projectId: number; access: DashboardAccess }) {
    const { projectId, access: a } = input;
    return this.db.transaction(async (em) => {
      await this.records.lock(projectId);
      const def = await this.records.ensureDefault(em, projectId);
      const dashboards = await em.find(Dashboard, {
        where: [
          { projectId, kind: 'project_default' },
          { projectId, ownerUserId: a.userId, kind: 'personal' },
        ],
        order: { id: 'ASC' },
      });
      const pref = await em.findOne(DashboardPreference, {
        where: { projectId, userId: a.userId },
      });
      return {
        dashboards: dashboards.map((d) => this.records.present(d, a)),
        selectedDashboardId: dashboards.some((d) => d.id === pref?.dashboardId)
          ? pref!.dashboardId
          : def.id,
      };
    });
  }
}
