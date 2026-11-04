import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditActor, AuditLogService, computeDiff } from '../../../audit-log/audit-log.service';
import { TestCaseMetadata } from '../../../test-cases/test-case-metadata.entity';
import { TestCase } from '../../../test-cases/test-case.entity';
import { invalidateTestCaseCaches } from '../../domain/test-case-cache';
import { loadTestCase, snapshotTestCase } from '../../domain/test-case-record';

@Injectable()
export class DeleteTestCaseMetadataKeyUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @InjectRepository(TestCaseMetadata) private readonly metaRepo: Repository<TestCaseMetadata>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: AuditLogService
  ) {}

  async execute(input: { id: number; key: string; actor?: AuditActor }): Promise<void> {
    const { id, key, actor = { id: null, sub: null } } = input;
    const tc = await loadTestCase(this.repo, id);
    const before = snapshotTestCase(tc);
    await this.metaRepo.delete({ testCaseId: id, key });
    const updated = await loadTestCase(this.repo, id);
    await invalidateTestCaseCaches(this.cache, updated.projectId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
  }
}
