import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IdentityAuditFacade } from '../../identity/public/identity-audit.facade';
import { DatabaseTransactionScope, DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { Inject } from '@nestjs/common';
import { restoreDashboardBackup } from '../domain/dashboards/dashboard-backup';
import { Dashboard } from '../domain/dashboards/dashboard.entity';
import { WidgetRegistry } from '../domain/dashboards/widget.registry';
import { DashboardBackup, DashboardRestoreMaps } from './execution-dashboard-backup.types';

/** Owns dashboard data participation in project backup and restore. */
@Injectable()
export class ExecutionDashboardBackupFacade {
  constructor(
    private readonly db: DataSource,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
    private readonly registry: WidgetRegistry,
    private readonly audit: IdentityAuditFacade,
  ) {}

  exportDefault(scope: DatabaseTransactionScope, projectId: number): Promise<DashboardBackup | null> {
    return this.scopes.within(scope, async () => {
      const row = await this.db.getRepository(Dashboard).findOne({ where: { projectId, kind: 'project_default' } });
      return row ? { name: row.name, schemaVersion: row.schemaVersion, widgets: row.widgets } : null;
    });
  }

  restoreDefault(scope: DatabaseTransactionScope, projectId: number, input: DashboardBackup | null,
    maps: DashboardRestoreMaps, warnings: string[], actorUserId: number | null): Promise<void> {
    return this.scopes.within(scope, async () => {
      const repo = this.db.getRepository(Dashboard);
      await repo.delete({ projectId, kind: 'project_default' });
      const restored = restoreDashboardBackup(input, maps, warnings, this.registry.starterWidgets());
      const row = await repo.save(repo.create({ ...restored, projectId, ownerUserId: null, kind: 'project_default', revision: 1 }));
      await this.audit.writeTransactional(scope, { entityType: 'ProjectDashboard', entityId: row.id, projectId,
        action: 'created', actorId: actorUserId, actorSub: null, diff: { restoredFromBackup: true } });
    });
  }
}
