import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { Tag } from '../../domain/tag.entity';
import { bumpTestCaseGeneration } from '../../domain/test-case-cache';
import { loadTestCase, snapshotTestCase } from '../../domain/test-case-record';
import { TestCase } from '../../domain/test-case.entity';

@Injectable()
export class AddTestCaseTagUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @InjectRepository(Tag) private readonly tagRepo: Repository<Tag>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  async execute(input: { testCaseId: number; tagId: number; actor?: AuditActor }): Promise<TestCase> {
    const { testCaseId, tagId, actor = { id: null, sub: null } } = input;
    const tc = await loadTestCase(this.repo, testCaseId);
    const before = snapshotTestCase(tc);
    const tag = await this.tagRepo.findOne({ where: { id: tagId } });
    if (!tag) throw new NotFoundException(`Tag #${tagId} not found`);
    if (!tc.tags.find((t) => t.id === tagId)) {
      tc.tags.push(tag);
      await this.repo.save(tc);
      // Search now matches on tag names, so cached lists must be invalidated.
      await bumpTestCaseGeneration(this.cache, tc.projectId);
    }
    const updated = await loadTestCase(this.repo, testCaseId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }
}
