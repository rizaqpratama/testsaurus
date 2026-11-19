import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { TEST_CASE_TRASH_RETENTION_DAYS } from '@testsaurus/shared';
import { AuditActor } from '../../../identity/public/audit-record';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestCaseTrashParticipants } from '../../public/test-case-trash-participants';
import { TestCase } from '../test-case.entity';
import { invalidateTrashCaches } from './trash-cache';

export const TRASH_DAY_MS = 86_400_000;

/** Permanent removal of trashed cases, by request or by the daily retention sweep. */
@Injectable()
export class TestCasePurge {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly participants: TestCaseTrashParticipants,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async purge(projectId: number, ids: number[], actor: AuditActor): Promise<{ count: number }> {
    const unique = [...new Set(ids)];
    let purged: TestCase[] = [];
    await this.dataSource.transaction(async (em) => {
      purged = (await em.find(TestCase, { where: { projectId, id: In(unique) }, withDeleted: true })).filter((c) => c.deletedAt != null);
      if (purged.length !== unique.length) {
        throw new NotFoundException('Only test cases in Trash can be permanently deleted');
      }
      await this.hardDelete(em, purged.map((c) => c.id));
    });
    for (const testCase of purged) {
      this.auditLog?.log('TestCase', testCase.id, projectId, 'purged', actor, { refId: testCase.refId, title: testCase.title });
    }
    await invalidateTrashCaches(this.cache, projectId, new Set());
    return { count: purged.length };
  }

  /** Daily retention sweep. Returns how many cases were permanently removed. */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - TEST_CASE_TRASH_RETENTION_DAYS * TRASH_DAY_MS);
    const expired = await this.dataSource
      .getRepository(TestCase)
      .createQueryBuilder('tc')
      .withDeleted()
      .select(['tc.id', 'tc.projectId', 'tc.refId'])
      .where('tc.deletedAt IS NOT NULL AND tc.deletedAt < :cutoff', { cutoff })
      .getMany();
    if (!expired.length) return 0;
    await this.dataSource.transaction((em) => this.hardDelete(em, expired.map((c) => c.id)));
    const projects = new Set(expired.map((c) => c.projectId));
    for (const projectId of projects) await invalidateTrashCaches(this.cache, projectId, new Set());
    for (const testCase of expired) {
      this.auditLog?.log('TestCase', testCase.id, testCase.projectId, 'purged', { id: null, sub: null }, { refId: testCase.refId, reason: 'retention-expired' });
    }
    return expired.length;
  }

  /**
   * Run items keep their snapshot and results: the FK is SET NULL, and
   * Execution stamps `sourceDeletedAt` first so they read as "purged", not "live".
   */
  private async hardDelete(em: EntityManager, ids: number[]): Promise<void> {
    if (!ids.length) return;
    await this.participants.executionParticipant.purgeCases(this.transactions.current()!, ids);
    await em.delete(TestCase, { id: In(ids) });
  }
}
