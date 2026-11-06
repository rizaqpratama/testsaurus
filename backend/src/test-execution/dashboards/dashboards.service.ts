import {
  BadRequestException,
  ConflictException,
  ForbiddenException, Inject, Injectable,
  NotFoundException
} from '@nestjs/common';
import type { DashboardWidget, SaveDashboard } from '@testsaurus/shared';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { IdentityAuditFacade } from '../../identity/public/identity-audit.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../../test-management/public/catalog-review.facade';
import {
  DashboardAccess,
  DashboardAccessPolicy,
} from './dashboard-access.policy';
import { Dashboard, DashboardPreference } from './dashboard.entity';
import { WidgetRegistry } from './widget.registry';
@Injectable()
export class DashboardsService {
  constructor(
    private readonly db: DataSource,
    private readonly policy: DashboardAccessPolicy,
    private readonly registry: WidgetRegistry,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
    private readonly auditLedger: IdentityAuditFacade,
  ) {}
  private async lock(_em: EntityManager, projectId: number) {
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
  private async find(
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
  private present(d: Dashboard, a: DashboardAccess) {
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
  private name(input: unknown) {
    if (typeof input !== 'string' || !input.trim() || input.trim().length > 80)
      throw new BadRequestException(
        'Dashboard name must contain 1–80 characters',
      );
    return input.trim();
  }
  private revision(d: Dashboard, revision: number) {
    if (!Number.isInteger(revision) || revision < 1)
      throw new BadRequestException('expectedRevision is required');
    if (d.revision !== revision)
      throw new ConflictException(
        'Dashboard changed. Your draft has been retained; reload before saving again.',
      );
  }
  private async unique(em: EntityManager, d: Dashboard) {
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
  private clone(widgets: DashboardWidget[]) {
    return widgets.map((w) => ({
      ...JSON.parse(JSON.stringify(w)),
      id: randomUUID(),
    }));
  }
  private async audit(
    _em: EntityManager,
    d: Dashboard,
    userId: number,
    before: unknown,
  ) {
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
  async list(projectId: number, a: DashboardAccess) {
    return this.db.transaction(async (em) => {
      await this.lock(em, projectId);
      const def = await this.ensureDefault(em, projectId);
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
        dashboards: dashboards.map((d) => this.present(d, a)),
        selectedDashboardId: dashboards.some((d) => d.id === pref?.dashboardId)
          ? pref!.dashboardId
          : def.id,
      };
    });
  }
  async get(projectId: number, id: number, a: DashboardAccess) {
    return this.present(await this.find(this.db.manager, projectId, id, a), a);
  }
  async create(
    projectId: number,
    a: DashboardAccess,
    name: unknown,
    sourceId?: number,
  ) {
    return this.db.transaction(async (em) => {
      await this.lock(em, projectId);
      if (
        (await em.count(Dashboard, {
          where: { projectId, ownerUserId: a.userId, kind: 'personal' },
        })) >= 20
      )
        throw new BadRequestException('Personal dashboard limit reached');
      const source = sourceId
        ? await this.find(em, projectId, sourceId, a)
        : null;
      if (source && source.schemaVersion !== 1)
        throw new BadRequestException('Unsupported dashboard schema');
      const permitted = source
        ? await this.registry.copy(source.widgets, projectId, a)
        : [];
      const trimmed = this.name(name);
      const d = em.create(Dashboard, {
        projectId,
        ownerUserId: a.userId,
        kind: 'personal',
        name: trimmed,
        normalizedName: trimmed.toLowerCase(),
        widgets: this.clone(permitted),
        revision: 1,
        schemaVersion: 1,
      });
      await this.unique(em, d);
      const saved = await em.save(d);
      return {
        ...this.present(saved, a),
        omittedWidgetCount: (source?.widgets.length ?? 0) - permitted.length,
      };
    });
  }
  async save(
    projectId: number,
    id: number,
    a: DashboardAccess,
    input: SaveDashboard,
    reset = false,
  ) {
    return this.db.transaction(async (em) => {
      await this.lock(em, projectId);
      const d = await this.find(em, projectId, id, a);
      if (!this.policy.canEdit(d, a))
        throw new ForbiddenException('Cannot edit this dashboard');
      if (d.schemaVersion !== 1)
        throw new BadRequestException('Unsupported dashboard schema');
      this.revision(d, input.expectedRevision);
      const before = { name: d.name, widgets: d.widgets, revision: d.revision };
      let omittedWidgetCount = 0;
      if (reset) {
        const source =
          d.kind === 'personal'
            ? await this.ensureDefault(em, projectId)
            : null;
        if (source && source.schemaVersion !== 1)
          throw new BadRequestException('Unsupported default schema');
        const permitted = source
          ? await this.registry.copy(source.widgets, projectId, a)
          : this.registry.starterWidgets();
        if (!source) await this.registry.validateSave(permitted, [], projectId, a);
        omittedWidgetCount = (source?.widgets.length ?? 0) - permitted.length;
        d.widgets = this.clone(permitted);
      } else {
        await this.registry.validateSave(
          input.widgets,
          d.widgets,
          projectId,
          a,
        );
        d.name = this.name(input.name);
        d.normalizedName = d.name.toLowerCase();
        d.widgets = input.widgets;
      }
      await this.unique(em, d);
      d.revision++;
      await em.save(d);
      await this.audit(em, d, a.userId, before);
      return { ...this.present(d, a), omittedWidgetCount };
    });
  }
  async remove(
    projectId: number,
    id: number,
    a: DashboardAccess,
    revision: number,
  ) {
    return this.db.transaction(async (em) => {
      await this.lock(em, projectId);
      const d = await this.find(em, projectId, id, a);
      if (d.kind !== 'personal' || d.ownerUserId !== a.userId)
        throw new ForbiddenException('Project Default cannot be deleted');
      this.revision(d, revision);
      const def = await this.ensureDefault(em, projectId);
      await em.update(
        DashboardPreference,
        { projectId, dashboardId: id },
        { dashboardId: def.id },
      );
      await em.remove(d);
      return { deleted: true, selectedDashboardId: def.id };
    });
  }
  async select(projectId: number, id: number, a: DashboardAccess) {
    return this.db.transaction(async (em) => {
      await this.lock(em, projectId);
      await this.find(em, projectId, id, a);
      await em.upsert(
        DashboardPreference,
        { projectId, userId: a.userId, dashboardId: id },
        ['projectId', 'userId'],
      );
      return { dashboardId: id };
    });
  }
}
