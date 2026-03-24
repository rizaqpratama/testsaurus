import { Injectable, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog, AuditEntityType, AuditAction } from './audit-log.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';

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

    const [created, updated] = await Promise.all([
      this.repo.findOne({
        where: { entityType, entityId, action: 'created' },
        relations: ['actor'],
        order: { createdAt: 'ASC' },
      }),
      this.repo.findOne({
        where: { entityType, entityId, action: 'updated' },
        relations: ['actor'],
        order: { createdAt: 'DESC' },
      }),
    ]);

    const format = (log: AuditLog | null) =>
      log
        ? {
            name: log.actor?.name ?? log.actorSub ?? 'Unknown',
            email: log.actor?.email ?? null,
            at: log.createdAt,
          }
        : null;

    const result = { createdBy: format(created), updatedBy: format(updated) };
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

    const qb = this.repo
      .createQueryBuilder('al')
      .leftJoinAndSelect('al.actor', 'actor')
      .where('al.projectId = :projectId', { projectId })
      .orderBy('al.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (entityType) qb.andWhere('al.entityType = :entityType', { entityType });
    if (entityId) qb.andWhere('al.entityId = :entityId', { entityId });

    const [data, total] = await qb.getManyAndCount();
    const result = { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
    await this.cache.set(cacheKey, result, 120_000);
    return result;
  }
}
