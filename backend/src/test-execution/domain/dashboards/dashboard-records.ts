import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { DashboardWidget } from '@testsaurus/shared';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../../../test-management/public/catalog-review.facade';
import {
  DashboardAccess,
  DashboardAccessPolicy,
} from './dashboard-access.policy';
import { Dashboard } from './dashboard.entity';
import { WidgetRegistry } from './widget.registry';

/**
 * The rules every dashboard write shares: the project write lock, the shared
 * default's creation, visibility, name and revision checks, and the audit entry
 * for the shared default. Each dashboard operation owns its own transaction and
 * calls these inside it, so locking, revision conflicts and audit atomicity stay
 * identical across operations.
 */
@Injectable()
export class DashboardRecords {
  constructor(
    private readonly db: DataSource,
    private readonly policy: DashboardAccessPolicy,
    private readonly registry: WidgetRegistry,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
    private readonly auditLedger: IdentityAuditFacade,
  ) {}

  /** Serialize writers on the project row; must run inside the caller's transaction. */
  async lock(projectId: number) {
    const p = await this.catalog.lockProject(projectId, this.scopes.current()!);
    if (!p) throw new NotFoundException('Project not found');
  }

  async ensureDefault(em: EntityManager, projectId: number) {
    let d = await em.findOne(Dashboard, {
      where: { projectId, kind: 'project_default' },
    });
    if (!d)
      d = await em.save(
        Dashboard,
        em.create(Dashboard, {
          projectId,
          ownerUserId: null,
          kind: 'project_default',
          name: 'Project Default',
          normalizedName: 'project default',
          widgets: this.registry.starterWidgets(),
          revision: 1,
          schemaVersion: 1,
        }),
      );
    return d;
  }

  async find(
    em: EntityManager,
    projectId: number,
    id: number,
    a: DashboardAccess,
  ) {
    const d = await em.findOne(Dashboard, { where: { id, projectId } });
    if (!d || !this.policy.canRead(d, a))
      throw new NotFoundException('Dashboard not found');
    return d;
  }

  present(d: Dashboard, a: DashboardAccess) {
    return {
      id: d.id,
      projectId: d.projectId,
      ownerUserId: d.ownerUserId,
      kind: d.kind,
      name: d.name,
      schemaVersion: d.schemaVersion,
      revision: d.revision,
      widgets: d.widgets,
      capabilities: this.policy.capabilities(d, a),
    };
  }

  name(input: unknown) {
    if (typeof input !== 'string' || !input.trim() || input.trim().length > 80)
      throw new BadRequestException(
        'Dashboard name must contain 1–80 characters',
      );
    return input.trim();
  }

  revision(d: Dashboard, revision: number) {
    if (!Number.isInteger(revision) || revision < 1)
      throw new BadRequestException('expectedRevision is required');
    if (d.revision !== revision)
      throw new ConflictException(
        'Dashboard changed. Your draft has been retained; reload before saving again.',
      );
  }

  async unique(em: EntityManager, d: Dashboard) {
    if (d.kind !== 'personal') return;
    const match = await em.findOne(Dashboard, {
      where: {
        projectId: d.projectId,
        ownerUserId: d.ownerUserId,
        normalizedName: d.normalizedName,
      },
    });
    if (match && match.id !== d.id)
      throw new ConflictException(
        'A personal dashboard with that name already exists',
      );
  }

  clone(widgets: DashboardWidget[]) {
    return widgets.map((w) => ({
      ...JSON.parse(JSON.stringify(w)),
      id: randomUUID(),
    }));
  }

  /** Only the shared default is audited. Written inside the caller's transaction so it commits or rolls back with the dashboard. */
  async audit(d: Dashboard, userId: number, before: unknown) {
    if (d.kind === 'project_default')
      await this.auditLedger.writeTransactional(this.scopes.current()!, {
          entityType: 'ProjectDashboard',
          entityId: d.id,
          projectId: d.projectId,
          action: 'updated',
          actorId: userId,
          actorSub: null,
          diff: {
            dashboard: {
              old: before,
              new: { name: d.name, widgets: d.widgets, revision: d.revision },
            },
          },
        });
  }

  /**
   * The shared skeleton of every edit to an existing dashboard (save and reset):
   * lock, visibility, edit permission, schema and revision checks, then the
   * operation's own change, then name uniqueness, the revision bump, the write and
   * the audit entry, all in one transaction. `change` returns how many widgets it
   * left out.
   */
  async edit(
    projectId: number,
    id: number,
    a: DashboardAccess,
    expectedRevision: number,
    change: (d: Dashboard, em: EntityManager) => Promise<number>,
  ) {
    return this.db.transaction(async (em) => {
      await this.lock(projectId);
      const d = await this.find(em, projectId, id, a);
      if (!this.policy.canEdit(d, a))
        throw new ForbiddenException('Cannot edit this dashboard');
      if (d.schemaVersion !== 1)
        throw new BadRequestException('Unsupported dashboard schema');
      this.revision(d, expectedRevision);
      const before = { name: d.name, widgets: d.widgets, revision: d.revision };
      const omittedWidgetCount = await change(d, em);
      await this.unique(em, d);
      d.revision++;
      await em.save(d);
      await this.audit(d, a.userId, before);
      return { ...this.present(d, a), omittedWidgetCount };
    });
  }
}
