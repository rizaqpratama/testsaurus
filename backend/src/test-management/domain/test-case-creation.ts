import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../identity/public/identity-audit.facade';
import { AuditActor } from '../../identity/public/audit-record';
import { normalizeName } from './normalize-name';
import { CatalogEnrichmentRegistry } from '../public/catalog-enrichment.registry';
import { NewTestCaseDefinition } from './new-test-case';
import { Tag } from './tag.entity';
import { invalidateTestCaseCaches } from './test-case-cache';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { loadTestCase, snapshotTestCase } from './test-case-record';
import { assertValidTestCaseContent, claimNextTestCaseRef, nextTestCaseSequence } from './test-case-rules';
import { TestCase } from './test-case.entity';

@Injectable()
export class TestCaseCreation {
  constructor(@InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @InjectRepository(Tag) private readonly tagRepo: Repository<Tag>, private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache, private readonly enrichment: CatalogEnrichmentRegistry,
    @Optional() private readonly auditLog?: IdentityAuditFacade) {}

  async create(projectId: number, folderId: number | null, isEmbedded: boolean, dto: NewTestCaseDefinition, actor: AuditActor): Promise<TestCase> {
    // Every insert funnels through here — the HTTP routes, the Cucumber import
    // and the AI graph nodes alike — so this is the one place that can
    // guarantee a stored title carries no surrounding whitespace. Resolved
    // before the transaction opens so a blank title costs no DB work.
    const title = normalizeName(dto.title, 'Title');

    assertValidTestCaseContent(dto.content || '');

    const tags = dto.tagIds?.length
      ? await this.tagRepo.findByIds(dto.tagIds)
      : [];

    const saved = await this.dataSource.transaction(async (em) => {
      const tc = em.create(TestCase, {
        title,
        content: dto.content || '',
        description: dto.description ?? null,
        status: dto.status as any || 'draft',
        priority: dto.priority as any || 'medium',
        automationTestCoverage: dto.automationTestCoverage as any || 'manual',
        isEmbedded,
        folderId,
        projectId,
        tags,
      });

      const created = await em.save(TestCase, tc);
      const ref = await claimNextTestCaseRef(projectId, em);
      created.refId = ref ? `${ref.prefix}-${ref.num}` : `TC-${created.id}`;
      // After claimNextRef: the project lock it takes is what makes this MAX+1
      // safe against a concurrent create in the same folder. The row's own
      // just-inserted 0 never inflates the result.
      created.sequence = await nextTestCaseSequence(projectId, folderId, em);
      await em.save(TestCase, created);

      if (dto.metadata?.length) {
        const metaEntities = dto.metadata.map((m) =>
          em.create(TestCaseMetadata, { ...m, testCaseId: created.id }),
        );
        await em.save(TestCaseMetadata, metaEntities);
      }

      return created;
    });

    const result = await loadTestCase(this.repo, saved.id);
    await invalidateTestCaseCaches(this.cache, result.projectId);
    this.enrichment.scheduleEmbed(result.id);
    if (!isEmbedded) {
      this.enrichment.warnDuplicate(result.id, result.content, result.projectId);
    }
    this.auditLog?.log('TestCase', result.id, result.projectId, 'created', actor, { after: snapshotTestCase(result) });
    return result;
  }
}
