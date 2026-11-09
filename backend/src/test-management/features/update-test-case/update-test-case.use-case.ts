import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { ForbiddenException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { normalizeName } from '../../domain/normalize-name';
import { Folder } from '../../domain/folder.entity';
import { Tag } from '../../domain/tag.entity';
import { invalidateTestCaseCaches } from '../../domain/test-case-cache';
import { TestCaseMetadata } from '../../domain/test-case-metadata.entity';
import { loadTestCase, snapshotTestCase } from '../../domain/test-case-record';
import { assertValidTestCaseContent, nextTestCaseSequence } from '../../domain/test-case-rules';
import { TestCase } from '../../domain/test-case.entity';
import { CatalogEnrichmentRegistry } from '../../public/catalog-enrichment.registry';
import { UpdateTestCaseDto } from './update-test-case.dto';

@Injectable()
export class UpdateTestCaseUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @InjectRepository(TestCaseMetadata) private readonly metaRepo: Repository<TestCaseMetadata>,
    @InjectRepository(Tag) private readonly tagRepo: Repository<Tag>,
    @InjectRepository(Folder) private readonly folderRepo: Repository<Folder>,
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly enrichment: CatalogEnrichmentRegistry,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  async execute(input: { id: number; dto: UpdateTestCaseDto; actor?: AuditActor; auditExtras?: Record<string, unknown> }): Promise<TestCase> {
    const { id, dto, actor = { id: null, sub: null }, auditExtras } = input;
    const tc = await loadTestCase(this.repo, id);
    const before = snapshotTestCase(tc);
    const d = dto as any;

    // Ahead of the before/after diff below, so an edit that only adds or removes
    // surrounding whitespace comes out as no change and writes no audit entry.
    if (d.title !== undefined) {
      d.title = normalizeName(d.title, 'Title');
    }

    if (d.content !== undefined) {
      assertValidTestCaseContent(d.content);
    }

    if (d.folderId !== undefined && d.folderId !== tc.folderId) {
      const newFolder = await this.folderRepo.findOne({ where: { id: d.folderId } });
      if (!newFolder) throw new NotFoundException(`Folder #${d.folderId} not found`);
      if (newFolder.projectId !== tc.projectId) {
        throw new ForbiddenException('A test case cannot be moved to a folder in another project');
      }
      d.projectId = newFolder.projectId;
      // Append to the target folder's end — the stale sequence from the old
      // folder would otherwise drop the case at an arbitrary mid-list spot.
      d.sequence = await nextTestCaseSequence(newFolder.projectId, newFolder.id, this.dataSource);
      tc.folder = newFolder;
    }

    if (d.tagIds !== undefined) {
      tc.tags = d.tagIds.length
        ? await this.tagRepo.findByIds(d.tagIds)
        : [];
    }

    if (d.metadata !== undefined) {
      await this.metaRepo.delete({ testCaseId: id });
      if (d.metadata.length) {
        const metaEntities = d.metadata.map((m: any) =>
          this.metaRepo.create({ ...m, testCaseId: id }),
        );
        await this.metaRepo.save(metaEntities);
      }
      // Remove the relation from the entity so TypeORM's cascade skips it entirely
      delete (tc as any).metadata;
    }

    const { metadata: _meta, tagIds: _tags, ...rest } = d;
    Object.assign(tc, rest);
    await this.repo.save(tc);

    const updated = await loadTestCase(this.repo, id);
    await invalidateTestCaseCaches(this.cache, updated.projectId);
    const contentChanged = rest.title !== undefined || rest.content !== undefined;
    if (contentChanged) {
      this.enrichment.scheduleEmbed(updated.id);
    }
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, {
        before,
        after,
        changes,
        ...auditExtras,
      });
    }
    return updated;
  }
}
