import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { BadRequestException, Inject, Injectable, Optional } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { Tag } from '../../domain/tag.entity';
import { invalidateTestCaseCaches } from '../../domain/test-case-cache';
import { snapshotTestCase } from '../../domain/test-case-record';
import { TestCase } from '../../domain/test-case.entity';
import { BulkTagMode, BulkTestCaseTagsDto } from './bulk-test-case-tags.dto';

function sameTagIds(left: Tag[], right: Tag[]): boolean {
  if (left.length !== right.length) return false;
  const ids = new Set(left.map((tag) => tag.id));
  return right.every((tag) => ids.has(tag.id));
}

function nextTagSet(mode: BulkTagMode, current: Tag[], chosen: Tag[]): Tag[] {
  if (mode === 'replace') return chosen;
  if (mode === 'append') {
    const have = new Set(current.map((tag) => tag.id));
    return [...current, ...chosen.filter((tag) => !have.has(tag.id))];
  }
  const drop = new Set(chosen.map((tag) => tag.id));
  return current.filter((tag) => !drop.has(tag.id));
}

@Injectable()
export class ApplyBulkTestCaseTagsUseCase {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  /**
   * Sets tags on many cases in this project. The whole request is one
   * transaction: a missing or foreign id rejects before any join row changes.
   * Cache invalidation stays outside the transaction so a rollback cannot
   * publish a generation the database never committed.
   */
  async execute(input: { projectId: number; dto: BulkTestCaseTagsDto; actor?: AuditActor }): Promise<{ updated: number }> {
    const { projectId, dto, actor = { id: null, sub: null } } = input;
    const testCaseIds = [...new Set(dto.testCaseIds)];
    const tagIds = [...new Set(dto.tagIds)];
    if (testCaseIds.length === 0) {
      throw new BadRequestException('Select at least one test case');
    }
    if (dto.mode !== 'replace' && tagIds.length === 0) {
      throw new BadRequestException('Select at least one tag');
    }

    const { updated, audits } = await this.dataSource.transaction(async (em) => {
      const cases = await em.find(TestCase, {
        where: { id: In(testCaseIds), projectId },
        relations: ['tags'],
      });
      if (cases.length !== testCaseIds.length) {
        throw new BadRequestException('One or more test cases are not in this project');
      }

      const chosen = tagIds.length
        ? await em.find(Tag, { where: { id: In(tagIds), projectId } })
        : [];
      if (chosen.length !== tagIds.length) {
        throw new BadRequestException('One or more tags are not in this project');
      }

      const audits: {
        id: number;
        before: Record<string, any>;
        after: Record<string, any>;
        changes: Record<string, { old: any; new: any }>;
      }[] = [];
      let updated = 0;

      for (const tc of cases) {
        const current = tc.tags ?? [];
        const next = nextTagSet(dto.mode, current, chosen);
        if (sameTagIds(current, next)) continue;

        const before = snapshotTestCase(tc);
        tc.tags = next;
        await em.save(TestCase, tc);
        updated += 1;

        const after = snapshotTestCase(tc);
        const changes = computeDiff(before, after);
        if (Object.keys(changes).length > 0) {
          audits.push({ id: tc.id, before, after, changes });
        }
      }

      return { updated, audits };
    });

    if (updated > 0) {
      await invalidateTestCaseCaches(this.cache, projectId);
      for (const entry of audits) {
        this.auditLog?.log('TestCase', entry.id, projectId, 'updated', actor, {
          before: entry.before,
          after: entry.after,
          changes: entry.changes,
        });
      }
    }

    return { updated };
  }
}
