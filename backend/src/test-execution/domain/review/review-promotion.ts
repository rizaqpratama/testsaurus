import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ReviewPromotionResponse, ReviewPromotionResult } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import type { AuditActor } from '../../../identity/public/audit-record';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogCasesFacade } from '../../../test-management/public/catalog-cases.facade';
import { CatalogReviewFacade } from '../../../test-management/public/catalog-review.facade';
import { AUTOMATED_REVIEW_MEMBERSHIP, MANUAL_REVIEW_MEMBERSHIP } from './review.sql';

/**
 * Promotes reviewed stale cases. The source lock, the membership share locks, the
 * catalog coverage write and the audit insert commit together per case, and cache
 * invalidation happens only after commit, so the workspace and run-scoped
 * operations cannot drift apart on locking, audit atomicity or post-commit work.
 */
@Injectable()
export class ReviewPromotion {
  private readonly logger = new Logger('ReviewService');

  constructor(
    private readonly db: DataSource,
    private readonly testCases: CatalogCasesFacade,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
  ) {}

  async promote(projectId: number, ids: number[], actor: AuditActor, runId?: number): Promise<ReviewPromotionResponse> {
    if (!ids.length || ids.length > 100 || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
      throw new BadRequestException('Submit between 1 and 100 positive case IDs');
    }
    if (runId !== undefined) {
      const [run] = await this.db.query('SELECT id FROM test_runs WHERE id = $1 AND "projectId" = $2', [runId, projectId]);
      if (!run) throw new NotFoundException('Test run not found in this project');
    }
    const results: ReviewPromotionResult[] = [];
    for (const id of [...new Set(ids)]) {
      try {
        const result = await this.db.transaction(async (em): Promise<ReviewPromotionResult> => {
          // Lock the source before inspecting coverage. Repeated/concurrent requests
          // see the committed coverage and cannot produce a second audit transition.
          const tc = await this.catalog.lockReviewCase(projectId, id, this.scopes.current()!);
          if (!tc) return { id, status: 'skipped', reason: 'Case is no longer available in this project.' };
          if (tc.automationTestCoverage !== 'stale') return { id, status: 'skipped', reason: 'Coverage is no longer stale.' };
          let membership = AUTOMATED_REVIEW_MEMBERSHIP;
          let membershipAlias = 'membership';
          const membershipParams = [id, projectId];
          if (runId !== undefined) {
            // Stabilize mode/current execution before choosing run-scoped membership.
            // A new execution must not replace the one whose case we are approving.
            const [run] = await em.query('SELECT "executionMode" FROM test_runs WHERE id = $1 AND "projectId" = $2 FOR SHARE', [runId, projectId]);
            if (!run) return { id, status: 'skipped', reason: 'Test run is no longer available in this project.' };
            if (run.executionMode === 'manual') {
              membership = MANUAL_REVIEW_MEMBERSHIP;
              membershipAlias = 'item';
            }
            membership += ' AND run.id = $3';
            membershipParams.push(runId);
          }
          // Hold qualifying membership and run rows until the source/audit commit.
          const members = await em.query(`SELECT 1
            ${membership.replaceAll('tc.id', '$1').replaceAll('tc."projectId"', '$2')}
            FOR SHARE OF ${membershipAlias}, run`, membershipParams);
          if (!members.length) return { id, status: 'skipped', reason: runId === undefined
            ? 'No configured automated run membership remains.' : 'Case no longer belongs to this run\'s current review membership.' };
          await this.catalog.promoteReviewedCase(projectId, id, this.scopes.current()!);
          // Audit and coverage commit atomically. A failed audit rolls back this case.
          await em.query(`INSERT INTO audit_logs ("entityType", "entityId", "projectId", action, "actorId", "actorSub", diff)
            VALUES ('TestCase', $1, $2, 'updated', $3, $4, $5::jsonb)`, [id, projectId, actor.id, actor.sub, JSON.stringify({
            before: { automationTestCoverage: 'stale' }, after: { automationTestCoverage: 'auto' },
            changes: { automationTestCoverage: { old: 'stale', new: 'auto' } },
          })]);
          return { id, status: 'success' };
        });
        results.push(result);
      } catch (error) {
        this.logger.warn(`Promotion failed for case ${id}: ${error instanceof Error ? error.message : 'unknown error'}`);
        results.push({ id, status: 'failed', reason: 'Could not promote this case. Retry to recheck its current eligibility.' });
      }
    }
    if (results.some((r) => r.status === 'success')) {
      // Do not misreport committed writes as failures if the cache is unavailable.
      try {
        await this.testCases.invalidateProjectCaches(projectId);
        await Promise.all(results.filter((r) => r.status === 'success').map((r) => this.cache.del(`audit:actors:TestCase:${r.id}`)));
      } catch (error) {
        this.logger.error('Review promotion committed but cache invalidation failed', error);
      }
    }
    return { results };
  }
}
