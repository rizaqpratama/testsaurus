import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { DashboardRecords } from '../../domain/dashboards/dashboard-records';
import { DashboardPreference } from '../../domain/dashboards/dashboard.entity';

@Injectable()
export class DeleteDashboardUseCase {
  constructor(
    private readonly db: DataSource,
    private readonly records: DashboardRecords,
  ) {}

  async execute(input: { projectId: number; id: number; access: DashboardAccess; expectedRevision: number }) {
    const { projectId, id, access: a, expectedRevision: revision } = input;
    return this.db.transaction(async (em) => {
      await this.records.lock(projectId);
      const d = await this.records.find(em, projectId, id, a);
      if (d.kind !== 'personal' || d.ownerUserId !== a.userId)
        throw new ForbiddenException('Project Default cannot be deleted');
      this.records.revision(d, revision);
      const def = await this.records.ensureDefault(em, projectId);
      await em.update(
        DashboardPreference,
        { projectId, dashboardId: id },
        { dashboardId: def.id },
      );
      await em.remove(d);
      return { deleted: true, selectedDashboardId: def.id };
    });
  }
}
