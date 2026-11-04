import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditActor, AuditLogService, computeDiff } from '../../../audit-log/audit-log.service';
import { TestCase } from '../../../test-cases/test-case.entity';
import { bumpTestCaseGeneration } from '../../domain/test-case-cache';
import { loadTestCase, snapshotTestCase } from '../../domain/test-case-record';

@Injectable()
export class RemoveTestCaseTagUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: AuditLogService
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
