import { Injectable, NotFoundException, Optional, Inject, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager, In, Not } from 'typeorm';
import { TestCase } from './test-case.entity';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { Folder } from '../folders/folder.entity';
import { Project } from '../projects/project.entity';
import { ProjectMember } from '../users/project-member.entity';
import { User } from '../users/user.entity';
import { CreateTestCaseDto } from './dto/create-test-case.dto';
import { UpdateTestCaseDto } from './dto/update-test-case.dto';
import { TestCaseQueryDto } from './dto/test-case-query.dto';
import { EmbeddingService, SimilarTestCase } from '../embedding/embedding.service';
import { SemanticSearchService } from '../embedding/semantic-search.service';
import { parseGherkin, generateFingerprint } from '../embedding/gherkin-parser';
import { AuditLogService, AuditActor, computeDiff } from '../audit-log/audit-log.service';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';

function snapshotTestCase(tc: TestCase): Record<string, any> {
  return {
    title: tc.title,
    content: tc.content,
    status: tc.status,
    priority: tc.priority,
    automationTestCoverage: tc.automationTestCoverage,
    folderId: tc.folderId,
    projectId: tc.projectId,
    isEmbedded: tc.isEmbedded,
    tags: tc.tags?.map((t) => t.name) ?? [],
    metadata:
      tc.metadata?.map((item) => ({
        key: item.key,
        value: item.value,
      })) ?? [],
  };
}

@Injectable()
export class TestCasesService {
  constructor(
    @InjectRepository(TestCase)
    private readonly repo: Repository<TestCase>,
    @InjectRepository(TestCaseMetadata)
    private readonly metaRepo: Repository<TestCaseMetadata>,
    @InjectRepository(Tag)
    private readonly tagRepo: Repository<Tag>,
    @InjectRepository(Folder)
    private readonly folderRepo: Repository<Folder>,
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly embeddingService?: EmbeddingService,
    @Optional() private readonly semanticSearchService?: SemanticSearchService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  private async getTcGeneration(projectId: number): Promise<number> {
    return (await this.cache.get<number>(`tc:gen:${projectId}`)) ?? 0;
  }

  private async claimNextRef(projectId: number, em: EntityManager): Promise<{ prefix: string; num: number } | null> {
    const project = await em.findOne(Project, {
      where: { id: projectId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!project?.tcPrefix) return null;
    project.nextRefNumber += 1;
    await em.save(Project, project);
    return { prefix: project.tcPrefix, num: project.nextRefNumber };
  }

  private async bumpTcGeneration(projectId: number): Promise<void> {
    await this.cache.set(`tc:gen:${projectId}`, Date.now(), 3_600_000);
  }

  async search(query: TestCaseQueryDto, currentUser: User | null) {
    const { q, tcRef, projectId, folderId, status, priority, tags, metadata, isEmbedded, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const applyMetadataFilters = (qb: any) => {
      if (metadata && metadata.length > 0) {
        metadata.forEach((m, i) => {
          qb.andWhere(`EXISTS (
            SELECT 1 FROM test_case_metadata m${i}
            WHERE m${i}.testCaseId = tc.id
            AND m${i}.key = :metaKey${i}
            AND m${i}.value LIKE :metaValue${i}
          )`, {
            [`metaKey${i}`]: m.key,
            [`metaValue${i}`]: `%${m.value}%`
          });
        });
      }
    };

    // Cache project-scoped queries. Cross-project searches depend on user membership so are not cached.
    if (projectId) {
      const gen = await this.getTcGeneration(projectId);
      const tagKey = tags?.length ? tags.slice().sort().join(',') : '';
      const metaKey = metadata?.length ? JSON.stringify(metadata) : '';
      const cacheKey = `tc:list:${projectId}:v${gen}:p${page}:l${limit}:q${q ?? ''}:r${tcRef ?? ''}:f${folderId ?? ''}:s${status ?? ''}:pr${priority ?? ''}:t${tagKey}:m${metaKey}:ie${isEmbedded ?? ''}`;
      const hit = await this.cache.get(cacheKey);
      if (hit) return hit;

      const qb = this.repo
        .createQueryBuilder('tc')
        .leftJoinAndSelect('tc.folder', 'folder')
        .leftJoinAndSelect('tc.tags', 'tag')
        .leftJoinAndSelect('tc.metadata', 'meta')
        .andWhere('tc.projectId = :projectId', { projectId });

      if (q) qb.andWhere('(tc.title LIKE :q OR tc.content LIKE :q OR tc.refId LIKE :q OR folder.name LIKE :q)', { q: `%${q}%` });
      if (tcRef) qb.andWhere('tc.refId = :tcRef', { tcRef });
      if (folderId) qb.andWhere('tc.folderId = :folderId', { folderId });
      if (status) qb.andWhere('tc.status = :status', { status });
      if (priority) qb.andWhere('tc.priority = :priority', { priority });
      if (tags && tags.length > 0) qb.andWhere('tag.name IN (:...tags)', { tags });
      if (isEmbedded !== undefined) qb.andWhere('tc.isEmbedded = :isEmbedded', { isEmbedded });
      applyMetadataFilters(qb);

      qb.orderBy('tc.updatedAt', 'DESC').skip(skip).take(limit);
      const [data, total] = await qb.getManyAndCount();
      const result = { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
      await this.cache.set(cacheKey, result, 300_000);
      return result;
    }

    const qb = this.repo
      .createQueryBuilder('tc')
      .leftJoinAndSelect('tc.folder', 'folder')
      .leftJoinAndSelect('tc.tags', 'tag')
      .leftJoinAndSelect('tc.metadata', 'meta');

    if (q) {
      qb.andWhere('(tc.title LIKE :q OR tc.content LIKE :q OR tc.refId LIKE :q OR folder.name LIKE :q)', { q: `%${q}%` });
    }
    if (tcRef) qb.andWhere('tc.refId = :tcRef', { tcRef });
    if (projectId) qb.andWhere('tc.projectId = :projectId', { projectId });
    if (folderId) qb.andWhere('tc.folderId = :folderId', { folderId });
    if (status) qb.andWhere('tc.status = :status', { status });
    if (priority) qb.andWhere('tc.priority = :priority', { priority });
    if (tags && tags.length > 0) {
      qb.andWhere('tag.name IN (:...tags)', { tags });
    }
    if (isEmbedded !== undefined) {
      qb.andWhere('tc.isEmbedded = :isEmbedded', { isEmbedded });
    }
    applyMetadataFilters(qb);

    // Scope global search to projects the user is a member of (unless super admin or projectId already set)
    if (!projectId && currentUser && !currentUser.isSuperAdmin) {
      const memberships = await this.dataSource
        .getRepository(ProjectMember)
        .find({ where: { userId: currentUser.id }, select: ['projectId'] });
      const ids = memberships.map((m) => m.projectId);
      if (ids.length === 0) {
        return { data: [], meta: { page, limit, total: 0, pages: 0 } };
      }
      qb.andWhere('tc.projectId IN (:...memberProjectIds)', { memberProjectIds: ids });
    }

    qb.orderBy('tc.updatedAt', 'DESC').skip(skip).take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }

  async findByProject(projectId: number, query: TestCaseQueryDto) {
    return this.search({ ...query, projectId }, null);
  }

  async findByFolder(folderId: number, query: TestCaseQueryDto) {
    return this.search({ ...query, folderId }, null);
  }

  async findOne(id: number): Promise<TestCase> {
    const tc = await this.repo.findOne({
      where: { id },
      relations: ['folder', 'folder.parent', 'folder.parent.parent', 'tags', 'metadata'],
    });
    if (!tc) throw new NotFoundException(`Test case #${id} not found`);
    return tc;
  }

  async createEmbedded(projectId: number, dto: CreateTestCaseDto, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    return this.createTestCase(projectId, null, true, dto, actor);
  }

  async createInProjectRoot(
    projectId: number,
    dto: CreateTestCaseDto,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestCase> {
    return this.createTestCase(projectId, null, false, dto, actor);
  }

  async create(folderId: number, dto: CreateTestCaseDto, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    const folder = await this.folderRepo.findOne({ where: { id: folderId } });
    if (!folder) throw new NotFoundException(`Folder #${folderId} not found`);
    return this.createTestCase(folder.projectId, folderId, false, dto, actor);
  }

  private async createTestCase(
    projectId: number,
    folderId: number | null,
    isEmbedded: boolean,
    dto: CreateTestCaseDto,
    actor: AuditActor,
  ): Promise<TestCase> {
    const tags = dto.tagIds?.length
      ? await this.tagRepo.findByIds(dto.tagIds)
      : [];

    const saved = await this.dataSource.transaction(async (em) => {
      const tc = em.create(TestCase, {
        title: dto.title,
        content: dto.content || '',
        status: dto.status as any || 'draft',
        priority: dto.priority as any || 'medium',
        automationTestCoverage: dto.automationTestCoverage as any || 'manual',
        isEmbedded,
        folderId,
        projectId,
        tags,
      });

      const created = await em.save(TestCase, tc);
      const ref = await this.claimNextRef(projectId, em);
      created.refId = ref ? `${ref.prefix}-${ref.num}` : `TC-${created.id}`;
      await em.save(TestCase, created);

      if (dto.metadata?.length) {
        const metaEntities = dto.metadata.map((m) =>
          em.create(TestCaseMetadata, { ...m, testCaseId: created.id }),
        );
        await em.save(TestCaseMetadata, metaEntities);
      }

      return created;
    });

    const result = await this.findOne(saved.id);
    await Promise.all([this.cache.del(`steps:${result.projectId}`), this.bumpTcGeneration(result.projectId)]);
    this.embeddingService?.scheduleEmbed(result.id);
    if (!isEmbedded) {
      this.checkAndWarnDuplicate(result.id, result.content, result.projectId);
    }
    this.auditLog?.log('TestCase', result.id, result.projectId, 'created', actor, { after: snapshotTestCase(result) });
    return result;
  }

  async update(id: number, dto: UpdateTestCaseDto, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    const tc = await this.findOne(id);
    const before = snapshotTestCase(tc);
    const d = dto as any;

    if (d.folderId !== undefined && d.folderId !== tc.folderId) {
      const newFolder = await this.folderRepo.findOne({ where: { id: d.folderId } });
      if (!newFolder) throw new NotFoundException(`Folder #${d.folderId} not found`);
      d.projectId = newFolder.projectId;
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

    const updated = await this.findOne(id);
    await Promise.all([this.cache.del(`steps:${updated.projectId}`), this.bumpTcGeneration(updated.projectId)]);
    const contentChanged = rest.title !== undefined || rest.content !== undefined;
    if (contentChanged) {
      this.embeddingService?.scheduleEmbed(updated.id);
    }
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  async remove(id: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const tc = await this.findOne(id);
    const before = snapshotTestCase(tc);
    const { id: tcId, projectId } = tc;
    await this.repo.remove(tc);
    await Promise.all([this.cache.del(`steps:${projectId}`), this.bumpTcGeneration(projectId)]);
    this.auditLog?.log('TestCase', tcId, projectId, 'deleted', actor, { before });
  }

  async upsertMetadata(
    id: number,
    items: { key: string; value: string }[],
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestCaseMetadata[]> {
    const tc = await this.findOne(id);
    const before = snapshotTestCase(tc);
    await this.metaRepo.delete({ testCaseId: id });
    let saved: TestCaseMetadata[] = [];
    if (items.length) {
      const entities = items.map((m) =>
        this.metaRepo.create({ ...m, testCaseId: id }),
      );
      saved = await this.metaRepo.save(entities);
    }

    const updated = await this.findOne(id);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }

    return saved;
  }

  async deleteMetadataKey(id: number, key: string, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const tc = await this.findOne(id);
    const before = snapshotTestCase(tc);
    await this.metaRepo.delete({ testCaseId: id, key });
    const updated = await this.findOne(id);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
  }

  async addTag(testCaseId: number, tagId: number, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    const tc = await this.findOne(testCaseId);
    const before = snapshotTestCase(tc);
    const tag = await this.tagRepo.findOne({ where: { id: tagId } });
    if (!tag) throw new NotFoundException(`Tag #${tagId} not found`);
    if (!tc.tags.find((t) => t.id === tagId)) {
      tc.tags.push(tag);
      await this.repo.save(tc);
    }
    const updated = await this.findOne(testCaseId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  async removeTag(testCaseId: number, tagId: number, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    const tc = await this.findOne(testCaseId);
    const before = snapshotTestCase(tc);
    tc.tags = tc.tags.filter((t) => t.id !== tagId);
    await this.repo.save(tc);
    const updated = await this.findOne(testCaseId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  async getProjectSteps(projectId: number): Promise<string[]> {
    const cacheKey = `steps:${projectId}`;
    const hit = await this.cache.get<string[]>(cacheKey);
    if (hit) return hit;

    const rows = await this.repo.find({
      where: { projectId },
      select: ['content'],
    });

    const stepPattern = /^\s*(Given|When|Then|And|But)\s+.+/i;
    const seen = new Set<string>();

    for (const row of rows) {
      if (!row.content) continue;
      for (const line of row.content.split('\n')) {
        if (stepPattern.test(line)) {
          seen.add(line.trim());
        }
      }
    }

    const result = Array.from(seen).sort();
    await this.cache.set(cacheKey, result, 900_000);
    return result;
  }

  async findSimilar(id: number, limit: number): Promise<SimilarTestCase[]> {
    const tc = await this.findOne(id);
    if (!this.semanticSearchService?.isEnabled) return [];
    try {
      const results = await this.semanticSearchService.findSimilar(id, tc.projectId, Math.min(limit, 50));
      // r.testCase.similarity already contains the Jaccard-blended score from rerankWithJaccard
      return results.map((r) => ({ ...r.testCase }));
    } catch (err: any) {
      this.logger.error(`findSimilar TC-${id}: ${err?.message ?? err}`, err?.stack);
      return [];
    }
  }

  async searchSemantic(
    projectId: number,
    query: string,
    limit: number,
    tags?: string[],
    status?: string,
    priority?: string,
    folderId?: number,
  ): Promise<SimilarTestCase[]> {
    if (!this.semanticSearchService?.isEnabled) return [];
    const results = await this.semanticSearchService.search({
      query: query.trim(),
      projectId,
      tags,
      status,
      priority,
      folderId,
      topK: Math.min(limit, 50),
    });
    return results.map((r) => ({ ...r.testCase, similarity: r.vectorScore }));
  }

  async syncRefIds(projectId: number, actor: AuditActor = { id: null, sub: null }) {
    const result = await this.dataSource.transaction(async (em) => {
      const project = await em.findOne(Project, {
        where: { id: projectId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!project) throw new NotFoundException(`Project #${projectId} not found`);

      const prefix = project.tcPrefix ?? 'TC';
      const testCases = await em.find(TestCase, {
        where: { projectId },
        select: ['id', 'refId'],
      });

      const targetRefIds = new Set<string>();
      const planned: { id: number; from: string | null; to: string; num: number }[] = [];
      const conflicts: { id: number; refId: string | null; target: string; reason: string }[] = [];
      let alreadySynced = 0;

      for (const tc of testCases) {
        // Keep the numeric part of the existing refId; fall back to the row id
        // (matches the `TC-${id}` default used at creation time)
        const suffix = tc.refId?.match(/-(\d+)$/);
        const num = suffix ? Number(suffix[1]) : tc.id;
        const target = `${prefix}-${num}`;
        if (tc.refId === target) {
          alreadySynced++;
          targetRefIds.add(target);
          continue;
        }
        if (targetRefIds.has(target)) {
          conflicts.push({ id: tc.id, refId: tc.refId, target, reason: 'duplicate ref number within project' });
          continue;
        }
        targetRefIds.add(target);
        planned.push({ id: tc.id, from: tc.refId, to: target, num });
      }

      // refId is globally unique, so a target may already be taken by another project
      if (planned.length) {
        const external = await em.find(TestCase, {
          where: { refId: In(planned.map((p) => p.to)), projectId: Not(projectId) },
          select: ['refId'],
        });
        if (external.length) {
          const taken = new Set(external.map((tc) => tc.refId));
          for (let i = planned.length - 1; i >= 0; i--) {
            if (taken.has(planned[i].to)) {
              const p = planned[i];
              conflicts.push({ id: p.id, refId: p.from, target: p.to, reason: 'ref id in use by another project' });
              planned.splice(i, 1);
            }
          }
        }
      }

      if (planned.length) {
        // Clear first so intermediate states never violate the unique constraint
        // (e.g. a case taking over a refId another case is about to give up)
        await em.update(TestCase, { id: In(planned.map((p) => p.id)) }, { refId: null });
        for (const p of planned) {
          await em.update(TestCase, { id: p.id }, { refId: p.to });
        }
      }

      // Keep the counter ahead of every synced number so future creates don't collide
      if (project.tcPrefix) {
        const maxNum = Math.max(0, ...testCases.map((tc) => {
          const p = planned.find((pl) => pl.id === tc.id);
          if (p) return p.num;
          const suffix = tc.refId?.match(/-(\d+)$/);
          return suffix ? Number(suffix[1]) : 0;
        }));
        if (maxNum > project.nextRefNumber) {
          project.nextRefNumber = maxNum;
          await em.save(Project, project);
        }
      }

      return {
        projectId,
        refIdPrefix: prefix,
        total: testCases.length,
        updated: planned.length,
        alreadySynced,
        conflicts,
        changes: planned.map(({ id, from, to }) => ({ id, from, to })),
      };
    });

    if (result.updated > 0) {
      await this.bumpTcGeneration(projectId);
      for (const c of result.changes) {
        this.auditLog?.log('TestCase', c.id, projectId, 'updated', actor, {
          changes: { refId: { old: c.from, new: c.to } },
        });
      }
    }

    const { changes: _changes, ...summary } = result;
    return summary;
  }

  async reembedProject(projectId: number) {
    if (!this.embeddingService?.isEnabled) {
      return { total: 0, succeeded: 0, failed: 0, message: 'Embedding service not available' };
    }
    return this.embeddingService.reembedProject(projectId);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private checkAndWarnDuplicate(
    testCaseId: number,
    content: string,
    projectId: number,
  ): void {
    if (!this.semanticSearchService) return;
    const parsed = parseGherkin(content ?? '');
    const fingerprint = generateFingerprint(parsed.whenSteps, parsed.thenSteps);
    if (!fingerprint) return;
    this.semanticSearchService
      .checkDuplicate(fingerprint, projectId, testCaseId)
      .then((dupes) => {
        if (dupes.length > 0) {
          const refs = dupes.map((d) => `${d.refId} "${d.title}"`).join(', ');
          this.logger.warn(
            `TC-${testCaseId} fingerprint matches existing test case(s): ${refs}`,
          );
        }
      })
      .catch(() => undefined);
  }

  private readonly logger = new Logger(TestCasesService.name);
}
