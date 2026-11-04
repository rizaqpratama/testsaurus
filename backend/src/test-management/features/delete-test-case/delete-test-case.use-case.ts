import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditActor, AuditLogService } from '../../../audit-log/audit-log.service';
import { TestCase } from '../../../test-cases/test-case.entity';
import { invalidateTestCaseCaches } from '../../domain/test-case-cache';
import { loadTestCase, snapshotTestCase } from '../../domain/test-case-record';

@Injectable()
export class DeleteTestCaseUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: AuditLogService
  ) {}

  async execute(input: { id: number; actor?: AuditActor }): Promise<void> {
    const { id, actor = { id: null, sub: null } } = input;
    const tc = await loadTestCase(this.repo, id);
    const before = snapshotTestCase(tc);
    const { id: tcId, projectId } = tc;
    await this.repo.remove(tc);
    await invalidateTestCaseCaches(this.cache, projectId);
    this.auditLog?.log('TestCase', tcId, projectId, 'deleted', actor, { before });
  }
}
