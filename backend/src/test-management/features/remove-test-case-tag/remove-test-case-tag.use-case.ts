import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { bumpTestCaseGeneration } from '../../domain/test-case-cache';
import { loadTestCase, snapshotTestCase } from '../../domain/test-case-record';
import { TestCase } from '../../domain/test-case.entity';

@Injectable()
export class RemoveTestCaseTagUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  async execute(input: { testCaseId: number; tagId: number; actor?: AuditActor }): Promise<TestCase> {
    const { testCaseId, tagId, actor = { id: null, sub: null } } = input;
    const tc = await loadTestCase(this.repo, testCaseId);
    const before = snapshotTestCase(tc);
    tc.tags = tc.tags.filter((t) => t.id !== tagId);
    await this.repo.save(tc);
    await bumpTestCaseGeneration(this.cache, tc.projectId);
    const updated = await loadTestCase(this.repo, testCaseId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }
}
