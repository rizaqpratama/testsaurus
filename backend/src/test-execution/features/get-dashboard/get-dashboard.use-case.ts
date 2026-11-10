import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DashboardAccess } from '../../domain/dashboards/dashboard-access.policy';
import { DashboardRecords } from '../../domain/dashboards/dashboard-records';

@Injectable()
export class GetDashboardUseCase {
  constructor(
    private readonly db: DataSource,
    private readonly records: DashboardRecords,
  ) {}

  async execute(input: { projectId: number; id: number; access: DashboardAccess }) {
    const { projectId, id, access: a } = input;
    return this.records.present(await this.records.find(this.db.manager, projectId, id, a), a);
  }
}
