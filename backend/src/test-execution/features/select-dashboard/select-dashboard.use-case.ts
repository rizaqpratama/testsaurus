import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { DashboardRecords } from '../../domain/dashboards/dashboard-records';
import { DashboardPreference } from '../../domain/dashboards/dashboard.entity';

@Injectable()
export class SelectDashboardUseCase {
  constructor(
    private readonly db: DataSource,
    private readonly records: DashboardRecords,
  ) {}

  async execute(input: { projectId: number; id: number; access: DashboardAccess }) {
    const { projectId, id, access: a } = input;
    return this.db.transaction(async (em) => {
      await this.records.lock(projectId);
      await this.records.find(em, projectId, id, a);
      await em.upsert(
        DashboardPreference,
        { projectId, userId: a.userId, dashboardId: id },
        ['projectId', 'userId'],
      );
      return { dashboardId: id };
    });
  }
}
