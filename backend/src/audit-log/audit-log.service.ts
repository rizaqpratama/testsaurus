import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { IdentityAuditActorsFacade } from '../identity/public/identity-audit-actors.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../platform/public/database-transaction-scopes';
import { AuditAction, AuditEntityType, AuditLog } from './audit-log.entity';

export interface AuditActor {
  id: number | null;
  sub: string | null;
}

/** Returns only the keys whose JSON-serialized value changed between before and after. */
export function computeDiff(
  before: Record<string, any>,
  after: Record<string, any>,
): Record<string, { old: any; new: any }> {
  const changes: Record<string, { old: any; new: any }> = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changes[key] = { old: before[key], new: after[key] };
    }
  }
  return changes;
}

@Injectable()
export class AuditLogService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly repo: Repository<AuditLog>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly identity: IdentityAuditActorsFacade,
    private readonly source: DataSource,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
  ) {}

  /**
   * Persist one audit log entry.
   * Failures are silently swallowed — audit logging must never break the main flow.
   */
  async log(
    entityType: AuditEntityType,
    entityId: number,
    projectId: number,
    action: AuditAction,
    actor: AuditActor,
    diff: Record<string, any>,
  ): Promise<void> {
    try {
      await this.repo.save(
        this.repo.create({
          entityType,
          entityId,
          projectId,
          action,
          actorId: actor.id,
          actorSub: actor.sub,
          diff,
        }),
      );
      await this.cache.del(`audit:actors:${entityType}:${entityId}`);
    } catch {
      // intentional no-op
    }
  }

  async getEntityActors(entityType: string, entityId: number) {
    const cacheKey = `audit:actors:${entityType}:${entityId}`;
    const hit = await this.cache.get(cacheKey);
    if (hit) return hit;

    const result = await this.readSnapshot(async () => {
      const [created, updated] = await Promise.all([
        this.repo.findOne({
          where: { entityType, entityId, action: 'created' },
          order: { createdAt: 'ASC' },
        }),
        this.repo.findOne({
          where: { entityType, entityId, action: 'updated' },
          order: { createdAt: 'DESC' },
        }),
      ]);

      const users = await this.identity.actorsByIds(
        [created?.actorId, updated?.actorId].filter((id): id is number => id != null),
        this.transactions.current(),
      );
      const actors = new Map(users.map(user => [user.id, user]));
      const format = (log: AuditLog | null) =>
        log
          ? {
              name: (log.actorId == null ? null : actors.get(log.actorId))?.name ?? log.actorSub ?? 'Unknown',
              email: (log.actorId == null ? null : actors.get(log.actorId))?.email ?? null,
              at: log.createdAt,
            }
          : null;

      return { createdBy: format(created), updatedBy: format(updated) };
    });
    await this.cache.set(cacheKey, result, 300_000);
    return result;
  }

  async findByProject(
    projectId: number,
    options: {
      page?: number;
      limit?: number;
      entityType?: string;
      entityId?: number;
    } = {},
  ) {
    const { page = 1, limit = 50, entityType, entityId } = options;
    const cacheKey = `audit:list:${projectId}:p${page}:l${limit}:et${entityType ?? ''}:ei${entityId ?? ''}`;
    const hit = await this.cache.get(cacheKey);
    if (hit) return hit;

    const result = await this.readSnapshot(async () => {
      const qb = this.repo
        .createQueryBuilder('al')
        .where('al.projectId = :projectId', { projectId })
        .orderBy('al.createdAt', 'DESC')
        .skip((page - 1) * limit)
        .take(limit);

      if (entityType) qb.andWhere('al.entityType = :entityType', { entityType });
      if (entityId) qb.andWhere('al.entityId = :entityId', { entityId });

      const [data, total] = await qb.getManyAndCount();
      const users = await this.identity.actorsByIds(
        [...new Set(data.map(log => log.actorId).filter((id): id is number => id != null))],
        this.transactions.current(),
      );
      const actors = new Map(users.map(user => [user.id, user]));
      return { data: data.map(log => ({ ...log, actor: log.actorId == null ? null : actors.get(log.actorId) ?? null })),
        meta: { page, limit, total, pages: Math.ceil(total / limit) } };
    });
    await this.cache.set(cacheKey, result, 120_000);
    return result;
  }
  /** Keep log rows and owner-supplied actors in one MVCC snapshot after removing the join. */
  private async readSnapshot<T>(read: () => Promise<T>): Promise<T> {
    const current = this.transactions.current();
    if (current) return this.transactions.within(current, read);
    return this.source.transaction('REPEATABLE READ', () => {
      const scope = this.transactions.current();
      if (!scope) throw new Error('Catalog projection read requires an active transaction scope');
      return this.transactions.within(scope, read);
    });
  }

}
