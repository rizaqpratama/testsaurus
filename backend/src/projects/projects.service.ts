import {
  Injectable,
  NotFoundException,
  ConflictException,
  Inject,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Repository } from 'typeorm';
import { Project } from './project.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { Tag } from '../tags/tag.entity';
import { Folder } from '../folders/folder.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TEST_RUN_STATUSES, type ProjectStats, type TestRunStatus } from '@testsaurus/shared';
import { eligibleCoverageQuery, summarizeCoverage } from '../coverage-reporting/coverage-summary';

// Outline parents summarize their example children and are not separate results.
const LEAF_RESULT_SQL = `NOT EXISTS (
  SELECT 1 FROM test_run_items child
  WHERE child."parentOutlineId" = item.id
    AND child."testRunExecutionId" = item."testRunExecutionId"
)`;

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project)
    private readonly repo: Repository<Project>,
    @InjectRepository(TestCase)
    private readonly tcRepo: Repository<TestCase>,
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly runItemRepo: Repository<TestRunItem>,
    @InjectRepository(Tag)
    private readonly tagRepo: Repository<Tag>,
    @InjectRepository(Folder)
    private readonly folderRepo: Repository<Folder>,
    @InjectRepository(TestSuite)
    private readonly suiteRepo: Repository<TestSuite>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
  ) {}

  async findAll(user: User): Promise<Project[]> {
    const gen = (await this.cache.get<number>('projects:gen')) ?? 0;
    const cacheKey = `projects:user:${user.id}:v${gen}`;
    const hit = await this.cache.get<Project[]>(cacheKey);
    if (hit) return hit;

    const projects = user.isSuperAdmin
      ? await this.repo.find({ order: { createdAt: 'ASC' } })
      : await this.repo
          .createQueryBuilder('p')
          .innerJoin('project_members', 'pm', 'pm.projectId = p.id AND pm.userId = :userId', { userId: user.id })
          .orderBy('p.createdAt', 'ASC')
          .getMany();

    await this.cache.set(cacheKey, projects, 300_000);
    return projects;
  }

  async bumpProjectsGen(): Promise<void> {
    await this.cache.set('projects:gen', Date.now(), 3_600_000);
  }

  async findOne(id: number): Promise<Project> {
    const project = await this.repo.findOne({ where: { id } });
    if (!project) throw new NotFoundException(`Project #${id} not found`);
    return project;
  }

  async create(dto: CreateProjectDto): Promise<Project> {
    const slug = dto.slug || this.slugify(dto.name);
    const existing = await this.repo.findOne({ where: [{ name: dto.name }, { slug }] });
    if (existing) throw new ConflictException('Project name or slug already exists');
    if (dto.tcPrefix) {
      const prefixConflict = await this.repo.findOne({ where: { tcPrefix: dto.tcPrefix } });
      if (prefixConflict) throw new ConflictException(`Prefix "${dto.tcPrefix}" is already in use`);
    }
    const project = this.repo.create({ ...dto, slug });
    const saved = await this.repo.save(project);

    // Auto-create default test suite for the project
    const defaultSuite = this.suiteRepo.create({
      name: 'Default TestSuite',
      description: 'Default test suite',
      projectId: saved.id,
      position: 0,
      isDefault: true,
    });
    await this.suiteRepo.save(defaultSuite);

    await this.bumpProjectsGen();
    return saved;
  }

  async update(id: number, dto: UpdateProjectDto): Promise<Project> {
    const project = await this.findOne(id);
    const d = dto as any;
    if (d.name && d.name !== project.name) {
      const existing = await this.repo.findOne({ where: { name: d.name } });
      if (existing) throw new ConflictException('Project name already exists');
    }
    if ('tcPrefix' in d) {
      // Normalize empty string to null
      if (!d.tcPrefix) d.tcPrefix = null;
      if (d.tcPrefix && d.tcPrefix !== project.tcPrefix) {
        const prefixConflict = await this.repo.findOne({ where: { tcPrefix: d.tcPrefix } });
        if (prefixConflict) throw new ConflictException(`Prefix "${d.tcPrefix}" is already in use`);
      }
    }
    if (d.slug) {
      project.slug = d.slug;
    } else if (d.name) {
      project.slug = this.slugify(d.name);
    }
    Object.assign(project, dto);
    const saved = await this.repo.save(project);
    await this.bumpProjectsGen();
    return saved;
  }

  async remove(id: number): Promise<void> {
    const project = await this.findOne(id);
    await this.repo.remove(project);
    await this.bumpProjectsGen();
  }

  async getStats(projectId: number): Promise<ProjectStats> {
    // Read on each page load so case edits, scheduled reclassification, and run
    // ingestion cannot leave a stale overview behind a separate stats cache.
    await this.findOne(projectId);

    const [
      tcByStatusRaw,
      tcByPriorityRaw,
      recentTcs,
      runByStatusRaw,
      recentRunsRaw,
      finishedExecutionsRaw,
      coverageByAutomationRaw,
      tagsRaw,
      folderBreakdownRaw,
      teamWorkloadRaw,
    ] = await Promise.all([
      this.tcRepo
        .createQueryBuilder('tc')
        .select('tc.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('tc.projectId = :projectId', { projectId })
        .groupBy('tc.status')
        .getRawMany(),

      this.tcRepo
        .createQueryBuilder('tc')
        .select('tc.priority', 'priority')
        .addSelect('COUNT(*)', 'count')
        .where('tc.projectId = :projectId', { projectId })
        .groupBy('tc.priority')
        .getRawMany(),

      this.tcRepo.find({
        where: { projectId },
        order: { createdAt: 'DESC' },
        take: 5,
        select: ['id', 'refId', 'title', 'status', 'priority', 'createdAt'],
      }),

      this.runRepo
        .createQueryBuilder('r')
        .select('r.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('r.projectId = :projectId', { projectId })
        .groupBy('r.status')
        .getRawMany(),

      this.runRepo
        .createQueryBuilder('r')
        .leftJoin('r.items', 'item', `item.testRunExecutionId = r.currentExecutionId AND ${LEAF_RESULT_SQL}`)
        .select('r.id', 'id')
        .addSelect('r.name', 'name')
        .addSelect('r.status', 'status')
        .addSelect('r.createdAt', 'createdAt')
        .addSelect('COUNT(item.id)', 'itemCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'passed' THEN 1 ELSE 0 END)`, 'passCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'failed' THEN 1 ELSE 0 END)`, 'failCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'skipped' THEN 1 ELSE 0 END)`, 'skipCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'error' THEN 1 ELSE 0 END)`, 'errorCount')
        .where('r.projectId = :projectId', { projectId })
        .groupBy('r.id')
        .orderBy('r.createdAt', 'DESC')
        .limit(5)
        .getRawMany(),

      // Select the latest five finished executions first; reverse for the chart later.
      // A parent outline is a rollup, so count its example outcomes only.
      this.executionRepo
        .createQueryBuilder('e')
        .innerJoin('e.testRun', 'r')
        .leftJoin('e.items', 'item', LEAF_RESULT_SQL)
        .select('r.id', 'id')
        .addSelect('e.id', 'executionId')
        .addSelect('r.name', 'name')
        .addSelect('e.createdAt', 'createdAt')
        .addSelect('e.finishedAt', 'finishedAt')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'passed' THEN 1 ELSE 0 END)`, 'passCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'failed' THEN 1 ELSE 0 END)`, 'failCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'error' THEN 1 ELSE 0 END)`, 'errorCount')
        .where('r.projectId = :projectId', { projectId })
        .andWhere('e.status IN (:...statuses)', { statuses: ['completed', 'failed'] })
        .andWhere('e.finishedAt IS NOT NULL')
        .groupBy('e.id')
        .addGroupBy('r.id')
        .orderBy('e.finishedAt', 'DESC')
        .addOrderBy('e.id', 'DESC')
        .limit(5)
        .getRawMany(),

      eligibleCoverageQuery(this.tcRepo, projectId).getRawMany(),

      this.tagRepo
        .createQueryBuilder('tag')
        .leftJoin('test_case_tags', 'tct', 'tct."tagId" = tag.id')
        .select('tag.id', 'id')
        .addSelect('tag.name', 'name')
        .addSelect('tag.color', 'color')
        .addSelect('COUNT(tct."testCaseId")', 'count')
        .where('tag.projectId = :projectId', { projectId })
        .groupBy('tag.id')
        .orderBy('count', 'DESC')
        .limit(8)
        .getRawMany(),

      this.folderRepo
        .createQueryBuilder('f')
        .leftJoin('test_cases', 'tc', 'tc.folderId = f.id')
        .select('f.id', 'id')
        .addSelect('f.name', 'name')
        .addSelect('COUNT(tc.id)', 'testCaseCount')
        .where('f.projectId = :projectId', { projectId })
        .andWhere('f.parentId IS NULL')
        .groupBy('f.id')
        .orderBy('f.position', 'ASC')
        .getRawMany(),

      this.runItemRepo
        .createQueryBuilder('item')
        .innerJoin('item.testRun', 'run')
        .select('item.assignedTo', 'assignedTo')
        .addSelect('COUNT(item.id)', 'total')
        .addSelect(
          `SUM(CASE WHEN item.executionStatus NOT IN ('not_executed') THEN 1 ELSE 0 END)`,
          'done',
        )
        .where('run.projectId = :projectId', { projectId })
        .andWhere('run.status = :inProgress', { inProgress: 'in_progress' })
        .andWhere('item.testRunExecutionId = run.currentExecutionId')
        .andWhere('item.assignedTo IS NOT NULL')
        .groupBy('item.assignedTo')
        .getRawMany(),
    ]);

    const tcByStatus = { draft: 0, active: 0, deprecated: 0 };
    tcByStatusRaw.forEach((r) => { tcByStatus[r.status] = Number(r.count); });
    const tcTotal = tcByStatus.draft + tcByStatus.active + tcByStatus.deprecated;

    const tcByPriority = { low: 0, medium: 0, high: 0, critical: 0 };
    tcByPriorityRaw.forEach((r) => { tcByPriority[r.priority] = Number(r.count); });

    const coverageSummary = summarizeCoverage(coverageByAutomationRaw);
    const categories = coverageSummary.categoryCounts;
    const runByStatus = Object.fromEntries(TEST_RUN_STATUSES.map((status) => [status, 0])) as Record<TestRunStatus, number>;
    let runTotal = 0;
    runByStatusRaw.forEach((r) => {
      const count = Number(r.count);
      runByStatus[r.status as TestRunStatus] = count;
      runTotal += count;
    });
    const passRateTrend = finishedExecutionsRaw.map((r) => {
      const passCount = Number(r.passCount);
      const failCount = Number(r.failCount);
      const errorCount = Number(r.errorCount);
      const executedCount = passCount + failCount + errorCount;
      return {
        id: Number(r.id),
        executionId: Number(r.executionId),
        name: r.name,
        createdAt: r.createdAt,
        finishedAt: r.finishedAt,
        passCount,
        failCount,
        errorCount,
        executedCount,
        passRate: executedCount > 0 ? Number(((passCount / executedCount) * 100).toFixed(4)) : null,
      };
    }).reverse();

    const result: ProjectStats = {
      calculatedAt: new Date().toISOString(),
      testCases: {
        total: tcTotal,
        byStatus: tcByStatus,
        byPriority: tcByPriority,
        recentlyAdded: recentTcs,
      },
      testRuns: {
        total: runTotal,
        byStatus: runByStatus,
        recent: recentRunsRaw.map((r) => ({
          id: r.id,
          name: r.name,
          status: r.status,
          createdAt: r.createdAt,
          itemCount: Number(r.itemCount),
          passCount: Number(r.passCount),
          failCount: Number(r.failCount),
          skipCount: Number(r.skipCount),
          errorCount: Number(r.errorCount),
        })),
        passRateTrend,
      },
      coverage: {
        eligibleCount: coverageSummary.eligibleCount,
        autoCount: categories.auto,
        manualCount: categories.manual,
        modifiedCount: categories.modified,
        staleCount: categories.stale,
        skippedCount: categories.skipped,
        otherCount: categories.other,
        unknownCount: categories.unknown,
        coveragePercent: coverageSummary.coveragePercent === null ? null : Number(coverageSummary.coveragePercent),
      },
      tags: tagsRaw.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        count: Number(t.count),
      })),
      folderBreakdown: folderBreakdownRaw.map((f) => ({
        id: f.id,
        name: f.name,
        testCaseCount: Number(f.testCaseCount),
      })),
      teamWorkload: teamWorkloadRaw.map((w) => ({
        assignedTo: w.assignedTo,
        total: Number(w.total),
        done: Number(w.done),
      })),
    };

    return result;
  }

  private slugify(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
  }
}
