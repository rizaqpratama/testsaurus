import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { invalidateTestCaseCaches } from '../../domain/test-case-cache';
import { TestCaseMetadata } from '../../domain/test-case-metadata.entity';
import { loadTestCase, snapshotTestCase } from '../../domain/test-case-record';
import { TestCase } from '../../domain/test-case.entity';

@Injectable()
export class UpsertTestCaseMetadataUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @InjectRepository(TestCaseMetadata) private readonly metaRepo: Repository<TestCaseMetadata>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  async execute(input: { id: number; items: { key: string; value: string }[]; actor?: AuditActor }): Promise<TestCaseMetadata[]> {
    const { id, items, actor = { id: null, sub: null } } = input;
    const tc = await loadTestCase(this.repo, id);
    const before = snapshotTestCase(tc);
    await this.metaRepo.delete({ testCaseId: id });
    let saved: TestCaseMetadata[] = [];
    if (items.length) {
      const entities = items.map((m) =>
        this.metaRepo.create({ ...m, testCaseId: id }),
      );
      saved = await this.metaRepo.save(entities);
    }

    const updated = await loadTestCase(this.repo, id);
    await invalidateTestCaseCaches(this.cache, updated.projectId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }

    return saved;
  }
}
