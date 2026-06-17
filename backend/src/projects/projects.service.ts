import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
  Inject,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { createSign, randomBytes } from 'crypto';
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
import { CompleteGithubConnectDto } from './dto/complete-github-connect.dto';
import { ValidateGithubProjectDto } from './dto/validate-github-project.dto';
import { User } from '../users/user.entity';

type GithubConnectState = {
  projectId: number;
  actorSub: string | null;
  expiresAt: number;
};

@Injectable()
export class ProjectsService {
  private readonly connectState = new Map<string, GithubConnectState>();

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
    private readonly config: ConfigService,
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

  async getStats(projectId: number) {
    const cacheKey = `stats:${projectId}`;
    const hit = await this.cache.get(cacheKey);
    if (hit) return hit;

    await this.findOne(projectId);

    const [
      tcByStatusRaw,
      tcByPriorityRaw,
      recentTcs,
      runByStatusRaw,
      recentRunsRaw,
      completedRunsRaw,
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
        .leftJoin('r.items', 'item')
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

      // ASC so the frontend trend chart shows oldest → newest left to right
      this.runRepo
        .createQueryBuilder('r')
        .leftJoin('r.items', 'item')
        .select('r.id', 'id')
        .addSelect('r.name', 'name')
        .addSelect('r.createdAt', 'createdAt')
        .addSelect('COUNT(item.id)', 'itemCount')
        .addSelect(`SUM(CASE WHEN item.executionStatus = 'passed' THEN 1 ELSE 0 END)`, 'passCount')
        .where('r.projectId = :projectId', { projectId })
        .andWhere('r.status = :completed', { completed: 'completed' })
        .groupBy('r.id')
        .orderBy('r.createdAt', 'ASC')
        .limit(5)
        .getRawMany(),

      this.tcRepo
        .createQueryBuilder('tc')
        .select('tc.automationTestCoverage', 'coverage')
        .addSelect('COUNT(*)', 'count')
        .where('tc.projectId = :projectId', { projectId })
        .andWhere('tc.status != :deprecated', { deprecated: 'deprecated' })
        .groupBy('tc.automationTestCoverage')
        .getRawMany(),

      this.tagRepo
        .createQueryBuilder('tag')
        .leftJoin('test_case_tags', 'tct', 'tct.tagId = tag.id')
        .select('tag.id', 'id')
        .addSelect('tag.name', 'name')
        .addSelect('tag.color', 'color')
        .addSelect('COUNT(tct.testCaseId)', 'count')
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
        .andWhere('item.assignedTo IS NOT NULL')
        .groupBy('item.assignedTo')
        .getRawMany(),
    ]);

    const tcByStatus = { draft: 0, active: 0, deprecated: 0 };
    tcByStatusRaw.forEach((r) => { tcByStatus[r.status] = Number(r.count); });
    const tcTotal = tcByStatus.draft + tcByStatus.active + tcByStatus.deprecated;

    const tcByPriority = { low: 0, medium: 0, high: 0, critical: 0 };
    tcByPriorityRaw.forEach((r) => { tcByPriority[r.priority] = Number(r.count); });

    const coverageByAutomation = {
      auto: 0,
      manual: 0,
      modified: 0,
      skipped: 0,
      other: 0,
    };
    coverageByAutomationRaw.forEach((r) => {
      const key = String(r.coverage ?? 'manual').toLowerCase();
      const count = Number(r.count);
      if (key in coverageByAutomation) {
        coverageByAutomation[key as keyof typeof coverageByAutomation] = count;
      } else {
        coverageByAutomation.other += count;
      }
    });

    const coveredTcCount = coverageByAutomation.auto;
    const denominatorTcCount = coverageByAutomation.manual + coverageByAutomation.modified;
    const coveragePercent = denominatorTcCount > 0
      ? Math.round((coveredTcCount / denominatorTcCount) * 100)
      : 0;

    const runByStatus = { not_started: 0, in_progress: 0, completed: 0 };
    runByStatusRaw.forEach((r) => { runByStatus[r.status] = Number(r.count); });
    const runTotal = runByStatus.not_started + runByStatus.in_progress + runByStatus.completed;

    const result = {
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
        passRateTrend: completedRunsRaw.map((r) => ({
          id: r.id,
          name: r.name,
          createdAt: r.createdAt,
          passRate: Number(r.itemCount) > 0
            ? Math.round((Number(r.passCount) / Number(r.itemCount)) * 100)
            : 0,
        })),
      },
      coverage: {
        coveredTcCount,
        activeTcCount: denominatorTcCount,
        autoCount: coverageByAutomation.auto,
        manualCount: coverageByAutomation.manual,
        modifiedCount: coverageByAutomation.modified,
        skippedCount: coverageByAutomation.skipped,
        otherCount: coverageByAutomation.other,
        coveragePercent,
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

    await this.cache.set(cacheKey, result, 300_000);
    return result;
  }

  // ─── GitHub App ───────────────────────────────────────────────────────────────

  async startGithubConnect(id: number, actorSub: string | null): Promise<{ state: string; authorizeUrl: string }> {
    await this.findOne(id);
    const appSlug = this.config.get<string>('GITHUB_APP_SLUG');
    if (!appSlug) throw new ServiceUnavailableException('GitHub App is not configured (missing GITHUB_APP_SLUG)');

    const state = randomBytes(24).toString('hex');
    this.connectState.set(state, { projectId: id, actorSub, expiresAt: Date.now() + 10 * 60 * 1000 });
    this.pruneExpiredConnectState();

    return { state, authorizeUrl: `https://github.com/apps/${encodeURIComponent(appSlug)}/installations/new?state=${encodeURIComponent(state)}` };
  }

  async completeGithubConnect(id: number, dto: CompleteGithubConnectDto, actorSub: string | null): Promise<Project> {
    const project = await this.findOne(id);
    const state = this.connectState.get(dto.state);
    if (!state || state.expiresAt < Date.now()) {
      this.connectState.delete(dto.state);
      throw new BadRequestException('GitHub connect state is invalid or expired');
    }
    if (state.projectId !== id) throw new BadRequestException('GitHub connect state does not match target project');
    if (state.actorSub && actorSub && state.actorSub !== actorSub) throw new BadRequestException('GitHub connect state does not match current user');
    this.connectState.delete(dto.state);

    const parsed = this.parseGithubOwner(dto.githubRepoUrl, dto.githubRepoOwner);
    project.githubInstallationId = dto.installationId.trim();
    project.githubRepoOwner = parsed?.owner ?? dto.githubRepoOwner?.trim() ?? project.githubRepoOwner;
    const saved = await this.repo.save(project);
    await this.bumpProjectsGen();
    return saved;
  }

  async disconnectGithub(id: number): Promise<Project> {
    const project = await this.findOne(id);
    project.githubInstallationId = null;
    project.githubRepoOwner = null;
    const saved = await this.repo.save(project);
    await this.bumpProjectsGen();
    return saved;
  }

  async validateGithubConfig(id: number, dto: ValidateGithubProjectDto): Promise<{ ok: boolean; errors: string[]; installationId: string | null; repoOwner: string | null }> {
    const project = await this.findOne(id);
    const installationId = (dto.githubInstallationId ?? project.githubInstallationId)?.trim() ?? null;
    const parsed = this.parseGithubOwner(dto.githubRepoUrl, dto.githubRepoOwner);
    const repoOwner = parsed?.owner ?? (dto.githubRepoOwner?.trim() ?? project.githubRepoOwner) ?? null;

    const errors: string[] = [];
    if (!installationId) errors.push('GitHub installation is not connected.');
    if (!repoOwner) errors.push('GitHub organisation/owner is required.');
    if (errors.length) return { ok: false, errors, installationId: null, repoOwner: null };

    await this.createInstallationToken(installationId!);
    return { ok: true, errors: [], installationId, repoOwner };
  }

  async createInstallationToken(installationId: string): Promise<string> {
    const appId = this.config.get<string>('GITHUB_APP_ID');
    const privateKeyRaw = this.config.get<string>('GITHUB_APP_PRIVATE_KEY');
    if (!appId || !privateKeyRaw) throw new ServiceUnavailableException('GitHub App credentials are not configured.');
    const privateKey = privateKeyRaw.replace(/\\n/g, '\n');
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId })).toString('base64url');
    const unsigned = `${header}.${payload}`;
    const sig = createSign('RSA-SHA256').update(unsigned).sign(privateKey);
    const appJwt = `${unsigned}.${sig.toString('base64url')}`;

    const res = await fetch(`https://api.github.com/app/installations/${installationId}/access_tokens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${appJwt}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!res.ok) throw new BadRequestException(`Unable to create GitHub installation token: ${await res.text()}`);
    const data = (await res.json()) as { token?: string };
    if (!data.token) throw new BadRequestException('GitHub installation token missing in response');
    return data.token;
  }

  private parseGithubOwner(repoUrl?: string, owner?: string): { owner: string } | null {
    if (owner?.trim()) return { owner: owner.trim() };
    const match = repoUrl?.trim().match(/^https?:\/\/github\.com\/([^\/\s]+)/i);
    return match ? { owner: match[1] } : null;
  }

  private pruneExpiredConnectState(): void {
    const now = Date.now();
    for (const [key, value] of this.connectState.entries()) {
      if (value.expiresAt < now) this.connectState.delete(key);
    }
  }

  private slugify(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
  }
}
