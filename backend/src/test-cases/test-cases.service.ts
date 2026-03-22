import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { TestCase } from './test-case.entity';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { Folder } from '../folders/folder.entity';
import { ProjectMember } from '../users/project-member.entity';
import { User } from '../users/user.entity';
import { CreateTestCaseDto } from './dto/create-test-case.dto';
import { UpdateTestCaseDto } from './dto/update-test-case.dto';
import { TestCaseQueryDto } from './dto/test-case-query.dto';
import { EmbeddingService, SimilarTestCase } from '../embedding/embedding.service';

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
    @Optional() private readonly embeddingService?: EmbeddingService,
  ) {}

  async search(query: TestCaseQueryDto, currentUser: User | null) {
    const { q, projectId, folderId, status, priority, tags, isEmbedded, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('tc')
      .leftJoinAndSelect('tc.folder', 'folder')
      .leftJoinAndSelect('tc.tags', 'tag')
      .leftJoinAndSelect('tc.metadata', 'meta');

    if (q) {
      qb.andWhere('(tc.title LIKE :q OR tc.content LIKE :q OR tc.refId LIKE :q OR folder.name LIKE :q)', { q: `%${q}%` });
    }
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

  async createEmbedded(projectId: number, dto: CreateTestCaseDto): Promise<TestCase> {
    const tags = dto.tagIds?.length
      ? await this.tagRepo.findByIds(dto.tagIds)
      : [];

    const tc = this.repo.create({
      title: dto.title,
      content: dto.content || '',
      status: dto.status as any || 'draft',
      priority: dto.priority as any || 'medium',
      isEmbedded: true,
      folderId: null,
      projectId,
      tags,
    });

    const saved = await this.repo.save(tc);
    saved.refId = `TC-${saved.id}`;
    await this.repo.save(saved);

    if (dto.metadata?.length) {
      const metaEntities = dto.metadata.map((m) =>
        this.metaRepo.create({ ...m, testCaseId: saved.id }),
      );
      await this.metaRepo.save(metaEntities);
    }

    const result = await this.findOne(saved.id);
    this.embeddingService?.scheduleEmbed(result.id, result.title, result.content);
    return result;
  }

  async create(folderId: number, dto: CreateTestCaseDto): Promise<TestCase> {
    const folder = await this.folderRepo.findOne({ where: { id: folderId } });
    if (!folder) throw new NotFoundException(`Folder #${folderId} not found`);

    const tags = dto.tagIds?.length
      ? await this.tagRepo.findByIds(dto.tagIds)
      : [];

    const tc = this.repo.create({
      title: dto.title,
      content: dto.content || '',
      status: dto.status as any || 'draft',
      priority: dto.priority as any || 'medium',
      folderId,
      projectId: folder.projectId,
      tags,
    });

    const saved = await this.repo.save(tc);
    saved.refId = `TC-${saved.id}`;
    await this.repo.save(saved);

    if (dto.metadata?.length) {
      const metaEntities = dto.metadata.map((m) =>
        this.metaRepo.create({ ...m, testCaseId: saved.id }),
      );
      await this.metaRepo.save(metaEntities);
    }

    const result = await this.findOne(saved.id);
    this.embeddingService?.scheduleEmbed(result.id, result.title, result.content);
    return result;
  }

  async update(id: number, dto: UpdateTestCaseDto): Promise<TestCase> {
    const tc = await this.findOne(id);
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
    }

    const { metadata: _meta, tagIds: _tags, ...rest } = d;
    Object.assign(tc, rest);
    await this.repo.save(tc);

    const updated = await this.findOne(id);
    const contentChanged = rest.title !== undefined || rest.content !== undefined;
    if (contentChanged) {
      this.embeddingService?.scheduleEmbed(updated.id, updated.title, updated.content);
    }
    return updated;
  }

  async remove(id: number): Promise<void> {
    const tc = await this.findOne(id);
    await this.repo.remove(tc);
  }

  async upsertMetadata(
    id: number,
    items: { key: string; value: string }[],
  ): Promise<TestCaseMetadata[]> {
    await this.findOne(id);
    await this.metaRepo.delete({ testCaseId: id });
    if (!items.length) return [];
    const entities = items.map((m) =>
      this.metaRepo.create({ ...m, testCaseId: id }),
    );
    return this.metaRepo.save(entities);
  }

  async deleteMetadataKey(id: number, key: string): Promise<void> {
    await this.metaRepo.delete({ testCaseId: id, key });
  }

  async addTag(testCaseId: number, tagId: number): Promise<TestCase> {
    const tc = await this.findOne(testCaseId);
    const tag = await this.tagRepo.findOne({ where: { id: tagId } });
    if (!tag) throw new NotFoundException(`Tag #${tagId} not found`);
    if (!tc.tags.find((t) => t.id === tagId)) {
      tc.tags.push(tag);
      await this.repo.save(tc);
    }
    return this.findOne(testCaseId);
  }

  async removeTag(testCaseId: number, tagId: number): Promise<TestCase> {
    const tc = await this.findOne(testCaseId);
    tc.tags = tc.tags.filter((t) => t.id !== tagId);
    await this.repo.save(tc);
    return this.findOne(testCaseId);
  }

  async getProjectSteps(projectId: number): Promise<string[]> {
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

    return Array.from(seen).sort();
  }

  async findSimilar(id: number, limit: number): Promise<SimilarTestCase[]> {
    const tc = await this.findOne(id);
    if (!this.embeddingService?.isEnabled) return [];
    return this.embeddingService.findSimilar(id, tc.projectId, Math.min(limit, 50));
  }

  async searchSemantic(projectId: number, q: string, limit: number): Promise<SimilarTestCase[]> {
    if (!this.embeddingService?.isEnabled) return [];
    return this.embeddingService.searchByText(projectId, q.trim(), Math.min(limit, 50));
  }

  async reembedProject(projectId: number) {
    if (!this.embeddingService?.isEnabled) {
      return { total: 0, succeeded: 0, failed: 0, message: 'Embedding service not available' };
    }
    return this.embeddingService.reembedProject(projectId);
  }
}
