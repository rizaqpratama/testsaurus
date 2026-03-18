import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { TestCase } from './test-case.entity';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { Folder } from '../folders/folder.entity';
import { CreateTestCaseDto } from './dto/create-test-case.dto';
import { UpdateTestCaseDto } from './dto/update-test-case.dto';
import { TestCaseQueryDto } from './dto/test-case-query.dto';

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
  ) {}

  async search(query: TestCaseQueryDto) {
    const { q, projectId, folderId, status, priority, tags, page = 1, limit = 20 } = query;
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

    qb.orderBy('tc.updatedAt', 'DESC').skip(skip).take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }

  async findByProject(projectId: number, query: TestCaseQueryDto) {
    return this.search({ ...query, projectId });
  }

  async findByFolder(folderId: number, query: TestCaseQueryDto) {
    return this.search({ ...query, folderId });
  }

  async findOne(id: number): Promise<TestCase> {
    const tc = await this.repo.findOne({
      where: { id },
      relations: ['folder', 'folder.parent', 'folder.parent.parent', 'tags', 'metadata'],
    });
    if (!tc) throw new NotFoundException(`Test case #${id} not found`);
    return tc;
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

    return this.findOne(saved.id);
  }

  async update(id: number, dto: UpdateTestCaseDto): Promise<TestCase> {
    const tc = await this.findOne(id);
    const d = dto as any;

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

    return this.findOne(id);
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
}
