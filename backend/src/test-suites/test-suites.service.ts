import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createSign, randomBytes } from 'crypto';
import { TestSuite } from './test-suite.entity';
import { CreateTestSuiteDto } from './dto/create-test-suite.dto';
import { UpdateTestSuiteDto } from './dto/update-test-suite.dto';
import { CompleteGithubConnectDto } from './dto/complete-github-connect.dto';
import { ValidateGithubSuiteDto } from './dto/validate-github-suite.dto';
import { UpsertTestSuiteWorkflowDto } from './dto/upsert-test-suite-workflow.dto';
import { UpsertTestSuiteBambooPlanDto } from './dto/upsert-test-suite-bamboo-plan.dto';
import { TestSuiteWorkflow } from './test-suite-workflow.entity';
import { TestSuiteBambooPlan } from './test-suite-bamboo-plan.entity';

type GithubConnectState = {
  projectId: number;
  suiteId: number;
  actorSub: string | null;
  expiresAt: number;
};

type GithubResolvedConfig = {
  installationId: string;
  repoOwner: string;
  repoName: string;
  repoUrl: string;
  defaultBranch: string;
  workflowFile: string;
};

@Injectable()
export class TestSuitesService {
  private readonly connectState = new Map<string, GithubConnectState>();

  constructor(
    @InjectRepository(TestSuite)
    private readonly repo: Repository<TestSuite>,
    @InjectRepository(TestSuiteWorkflow)
    private readonly workflowRepo: Repository<TestSuiteWorkflow>,
    @InjectRepository(TestSuiteBambooPlan)
    private readonly bambooPlanRepo: Repository<TestSuiteBambooPlan>,
    private readonly config: ConfigService,
  ) {}

  async findAll(projectId: number): Promise<TestSuite[]> {
    return this.repo.find({
      where: { projectId },
      order: { position: 'ASC', name: 'ASC' },
    });
  }

  async findOne(projectId: number, id: number): Promise<TestSuite> {
    const suite = await this.repo.findOne({ where: { id, projectId } });
    if (!suite) throw new NotFoundException(`TestSuite #${id} not found`);
    return suite;
  }

  async findDefault(projectId: number): Promise<TestSuite | null> {
    return this.repo.findOne({ where: { projectId, isDefault: true } });
  }

  async createDefault(projectId: number): Promise<TestSuite> {
    const suite = this.repo.create({
      name: 'Default TestSuite',
      description: 'Default test suite',
      projectId,
      position: 0,
      isDefault: true,
    });
    return this.repo.save(suite);
  }

  async create(projectId: number, dto: CreateTestSuiteDto): Promise<TestSuite> {
    const normalized = this.normalizeSuiteGithubFields(dto);
    const suite = this.repo.create({
      ...normalized,
      projectId,
      position: dto.position ?? 0,
      isDefault: false,
    });
    return this.repo.save(suite);
  }

  async update(
    projectId: number,
    id: number,
    dto: UpdateTestSuiteDto,
  ): Promise<TestSuite> {
    const suite = await this.findOne(projectId, id);
    if (suite.isDefault && dto.name && dto.name !== suite.name) {
      // Allow renaming default suite but warn? For now just allow.
    }
    Object.assign(suite, this.normalizeSuiteGithubFields(dto));
    return this.repo.save(suite);
  }

  async startGithubConnect(projectId: number, id: number, actorSub: string | null): Promise<{ state: string; authorizeUrl: string }> {
    await this.findOne(projectId, id);
    const appSlug = this.config.get<string>('GITHUB_APP_SLUG');
    if (!appSlug) {
      throw new ServiceUnavailableException('GitHub App is not configured (missing GITHUB_APP_SLUG)');
    }

    const state = randomBytes(24).toString('hex');
    this.connectState.set(state, {
      projectId,
      suiteId: id,
      actorSub,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    this.pruneExpiredConnectState();

    const authorizeUrl = `https://github.com/apps/${encodeURIComponent(appSlug)}/installations/new?state=${encodeURIComponent(state)}`;
    return { state, authorizeUrl };
  }

  async completeGithubConnect(
    projectId: number,
    id: number,
    dto: CompleteGithubConnectDto,
    actorSub: string | null,
  ): Promise<TestSuite> {
    const suite = await this.findOne(projectId, id);
    const state = this.connectState.get(dto.state);
    if (!state || state.expiresAt < Date.now()) {
      this.connectState.delete(dto.state);
      throw new BadRequestException('GitHub connect state is invalid or expired');
    }
    if (state.projectId !== projectId || state.suiteId !== id) {
      throw new BadRequestException('GitHub connect state does not match target suite');
    }
    if (state.actorSub && actorSub && state.actorSub !== actorSub) {
      throw new BadRequestException('GitHub connect state does not match current user');
    }
    this.connectState.delete(dto.state);

    const normalized = this.normalizeSuiteGithubFields({
      githubInstallationId: dto.installationId,
      githubRepoOwner: dto.githubRepoOwner,
      githubRepoName: dto.githubRepoName,
      githubRepoUrl: dto.githubRepoUrl,
      defaultBranch: dto.defaultBranch,
      workflowFile: dto.workflowFile,
    });

    suite.githubInstallationId = normalized.githubInstallationId ?? dto.installationId;
    suite.githubRepoOwner = normalized.githubRepoOwner ?? suite.githubRepoOwner;
    suite.githubRepoName = normalized.githubRepoName ?? suite.githubRepoName;
    suite.githubRepoUrl = normalized.githubRepoUrl ?? suite.githubRepoUrl;
    suite.defaultBranch = normalized.defaultBranch ?? suite.defaultBranch ?? 'main';
    suite.workflowFile = normalized.workflowFile ?? suite.workflowFile;

    return this.repo.save(suite);
  }

  async disconnectGithub(projectId: number, id: number): Promise<TestSuite> {
    const suite = await this.findOne(projectId, id);
    suite.githubInstallationId = null;
    suite.githubRepoUrl = null;
    suite.githubRepoOwner = null;
    suite.githubRepoName = null;
    suite.defaultBranch = suite.defaultBranch ?? 'main';
    suite.workflowFile = null;
    return this.repo.save(suite);
  }

  async validateGithubConfig(projectId: number, id: number, dto: ValidateGithubSuiteDto): Promise<{
    ok: boolean;
    errors: string[];
    warnings: string[];
    resolved: GithubResolvedConfig | null;
  }> {
    const suite = await this.findOne(projectId, id);
    const merged = this.normalizeSuiteGithubFields({
      githubInstallationId: dto.githubInstallationId ?? suite.githubInstallationId ?? undefined,
      githubRepoOwner: dto.githubRepoOwner ?? suite.githubRepoOwner ?? undefined,
      githubRepoName: dto.githubRepoName ?? suite.githubRepoName ?? undefined,
      githubRepoUrl: dto.githubRepoUrl ?? suite.githubRepoUrl ?? undefined,
      defaultBranch: dto.defaultBranch ?? suite.defaultBranch ?? undefined,
      workflowFile: dto.workflowFile ?? suite.workflowFile ?? undefined,
    });

    const errors: string[] = [];
    const warnings: string[] = [];

    if (!merged.githubInstallationId) errors.push('GitHub installation is not connected.');
    if (!merged.githubRepoOwner || !merged.githubRepoName) errors.push('Repository owner/name is required.');
    if (!merged.defaultBranch) errors.push('Default branch is required.');
    if (!merged.workflowFile) warnings.push('Workflow file is not set.');

    if (errors.length > 0 || !merged.githubInstallationId || !merged.githubRepoOwner || !merged.githubRepoName || !merged.defaultBranch) {
      return { ok: false, errors, warnings, resolved: null };
    }

    const token = await this.createInstallationToken(merged.githubInstallationId);
    await this.getRepo(merged.githubRepoOwner, merged.githubRepoName, token);
    await this.getBranch(merged.githubRepoOwner, merged.githubRepoName, merged.defaultBranch, token);
    if (merged.workflowFile) {
      const workflowPath = this.normalizeWorkflowPath(merged.workflowFile);
      await this.getWorkflowFile(merged.githubRepoOwner, merged.githubRepoName, workflowPath, merged.defaultBranch, token);
    }

    return {
      ok: true,
      errors: [],
      warnings,
      resolved: {
        installationId: merged.githubInstallationId,
        repoOwner: merged.githubRepoOwner,
        repoName: merged.githubRepoName,
        repoUrl: merged.githubRepoUrl ?? `https://github.com/${merged.githubRepoOwner}/${merged.githubRepoName}`,
        defaultBranch: merged.defaultBranch,
        workflowFile: this.normalizeWorkflowPath(merged.workflowFile ?? ''),
      },
    };
  }

  async remove(projectId: number, id: number): Promise<void> {
    const suite = await this.findOne(projectId, id);
    if (suite.isDefault) {
      throw new ForbiddenException('Cannot delete the default test suite');
    }
    const folderCount = await this.repo.manager
      .createQueryBuilder()
      .select('COUNT(*)', 'count')
      .from('folders', 'f')
      .where('f."testSuiteId" = :testSuiteId', { testSuiteId: id })
      .getRawOne();

    if (Number(folderCount?.count ?? 0) > 0) {
      throw new ConflictException('Cannot delete test suite that contains folders');
    }

    await this.repo.remove(suite);
  }

  async listWorkflows(projectId: number, suiteId: number): Promise<TestSuiteWorkflow[]> {
    await this.findOne(projectId, suiteId);
    return this.workflowRepo.find({ where: { suiteId }, order: { isDefault: 'DESC', name: 'ASC' } });
  }

  async createWorkflow(projectId: number, suiteId: number, dto: UpsertTestSuiteWorkflowDto): Promise<TestSuiteWorkflow> {
    await this.findOne(projectId, suiteId);
    const workflowFile = this.normalizeWorkflowPath(dto.workflowFile);
    const entity = this.workflowRepo.create({
      suiteId,
      name: dto.name.trim(),
      workflowFile,
      isDefault: !!dto.isDefault,
    });
    const saved = await this.workflowRepo.save(entity);
    if (saved.isDefault) {
      await this.workflowRepo
        .createQueryBuilder()
        .update(TestSuiteWorkflow)
        .set({ isDefault: false })
        .where('"suiteId" = :suiteId AND id != :id', { suiteId, id: saved.id })
        .execute();
    }
    return this.workflowRepo.findOneOrFail({ where: { id: saved.id } });
  }

  async updateWorkflow(projectId: number, suiteId: number, workflowId: number, dto: Partial<UpsertTestSuiteWorkflowDto>): Promise<TestSuiteWorkflow> {
    await this.findOne(projectId, suiteId);
    const workflow = await this.workflowRepo.findOne({ where: { id: workflowId, suiteId } });
    if (!workflow) throw new NotFoundException(`Workflow #${workflowId} not found`);
    if (dto.name !== undefined) workflow.name = dto.name.trim();
    if (dto.workflowFile !== undefined) workflow.workflowFile = this.normalizeWorkflowPath(dto.workflowFile);
    if (dto.isDefault !== undefined) workflow.isDefault = !!dto.isDefault;
    const saved = await this.workflowRepo.save(workflow);
    if (saved.isDefault) {
      await this.workflowRepo
        .createQueryBuilder()
        .update(TestSuiteWorkflow)
        .set({ isDefault: false })
        .where('"suiteId" = :suiteId AND id != :id', { suiteId, id: saved.id })
        .execute();
    }
    return this.workflowRepo.findOneOrFail({ where: { id: saved.id } });
  }

  async removeWorkflow(projectId: number, suiteId: number, workflowId: number): Promise<void> {
    await this.findOne(projectId, suiteId);
    const workflow = await this.workflowRepo.findOne({ where: { id: workflowId, suiteId } });
    if (!workflow) throw new NotFoundException(`Workflow #${workflowId} not found`);
    await this.workflowRepo.remove(workflow);
  }

  async listBambooPlans(projectId: number, suiteId: number): Promise<TestSuiteBambooPlan[]> {
    await this.findOne(projectId, suiteId);
    return this.bambooPlanRepo.find({ where: { suiteId }, order: { isDefault: 'DESC', name: 'ASC' } });
  }

  async createBambooPlan(projectId: number, suiteId: number, dto: UpsertTestSuiteBambooPlanDto): Promise<TestSuiteBambooPlan> {
    await this.findOne(projectId, suiteId);
    const entity = this.bambooPlanRepo.create({
      suiteId,
      name: dto.name.trim(),
      planKey: dto.planKey.trim(),
      planUrl: dto.planUrl?.trim() || null,
      buildUrl: dto.buildUrl?.trim() || null,
      isDefault: !!dto.isDefault,
    });
    const saved = await this.bambooPlanRepo.save(entity);
    if (saved.isDefault) {
      await this.bambooPlanRepo
        .createQueryBuilder()
        .update(TestSuiteBambooPlan)
        .set({ isDefault: false })
        .where('"suiteId" = :suiteId AND id != :id', { suiteId, id: saved.id })
        .execute();
    }
    return this.bambooPlanRepo.findOneOrFail({ where: { id: saved.id } });
  }

  async updateBambooPlan(projectId: number, suiteId: number, planId: number, dto: Partial<UpsertTestSuiteBambooPlanDto>): Promise<TestSuiteBambooPlan> {
    await this.findOne(projectId, suiteId);
    const plan = await this.bambooPlanRepo.findOne({ where: { id: planId, suiteId } });
    if (!plan) throw new NotFoundException(`Bamboo plan #${planId} not found`);
    if (dto.name !== undefined) plan.name = dto.name.trim();
    if (dto.planKey !== undefined) plan.planKey = dto.planKey.trim();
    if (dto.planUrl !== undefined) plan.planUrl = dto.planUrl?.trim() || null;
    if (dto.buildUrl !== undefined) plan.buildUrl = dto.buildUrl?.trim() || null;
    if (dto.isDefault !== undefined) plan.isDefault = !!dto.isDefault;
    const saved = await this.bambooPlanRepo.save(plan);
    if (saved.isDefault) {
      await this.bambooPlanRepo
        .createQueryBuilder()
        .update(TestSuiteBambooPlan)
        .set({ isDefault: false })
        .where('"suiteId" = :suiteId AND id != :id', { suiteId, id: saved.id })
        .execute();
    }
    return this.bambooPlanRepo.findOneOrFail({ where: { id: saved.id } });
  }

  async removeBambooPlan(projectId: number, suiteId: number, planId: number): Promise<void> {
    await this.findOne(projectId, suiteId);
    const plan = await this.bambooPlanRepo.findOne({ where: { id: planId, suiteId } });
    if (!plan) throw new NotFoundException(`Bamboo plan #${planId} not found`);
    await this.bambooPlanRepo.remove(plan);
  }

  private normalizeSuiteGithubFields<T extends object>(dto: T): T {
    const next = { ...dto } as T & {
      githubRepoUrl?: string;
      githubRepoOwner?: string;
      githubRepoName?: string;
      workflowFile?: string;
      defaultBranch?: string;
      githubInstallationId?: string;
    };

    const parsed = this.parseGithubRepo(next.githubRepoUrl, next.githubRepoOwner, next.githubRepoName);
    if (parsed) {
      next.githubRepoOwner = parsed.owner;
      next.githubRepoName = parsed.name;
      next.githubRepoUrl = `https://github.com/${parsed.owner}/${parsed.name}`;
    }

    if (typeof next.workflowFile === 'string') {
      next.workflowFile = this.normalizeWorkflowPath(next.workflowFile);
    }
    if (typeof next.defaultBranch === 'string') {
      next.defaultBranch = next.defaultBranch.trim();
    }
    if (typeof next.githubInstallationId === 'string') {
      next.githubInstallationId = next.githubInstallationId.trim();
    }
    return next;
  }

  private parseGithubRepo(repoUrl?: string, owner?: string, name?: string): { owner: string; name: string } | null {
    const cleanOwner = owner?.trim();
    const cleanName = name?.trim();
    if (cleanOwner && cleanName) {
      return { owner: cleanOwner, name: cleanName.replace(/\.git$/i, '') };
    }
    const cleanUrl = repoUrl?.trim();
    if (!cleanUrl) return null;
    const match = cleanUrl.match(/^https?:\/\/github\.com\/([^\/\s]+)\/([^\/\s]+?)(?:\.git)?\/?$/i);
    if (!match) return null;
    return { owner: match[1], name: match[2] };
  }

  private normalizeWorkflowPath(path: string): string {
    const value = path.trim().replace(/^\/+/, '');
    if (!value) return value;
    if (value.startsWith('.github/workflows/')) return value;
    return `.github/workflows/${value}`;
  }

  private pruneExpiredConnectState(): void {
    const now = Date.now();
    for (const [key, value] of this.connectState.entries()) {
      if (value.expiresAt < now) this.connectState.delete(key);
    }
  }

  private async createInstallationToken(installationId: string): Promise<string> {
    const appId = this.config.get<string>('GITHUB_APP_ID');
    const privateKeyRaw = this.config.get<string>('GITHUB_APP_PRIVATE_KEY');
    if (!appId || !privateKeyRaw) {
      throw new ServiceUnavailableException('GitHub App credentials are not configured.');
    }
    const privateKey = privateKeyRaw.replace(/\\n/g, '\n');
    const now = Math.floor(Date.now() / 1000);
    const header = this.base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = this.base64UrlEncode(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }));
    const unsigned = `${header}.${payload}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(privateKey);
    const appJwt = `${unsigned}.${this.base64UrlEncodeBuffer(signature)}`;

    const response = await fetch(`https://api.github.com/app/installations/${installationId}/access_tokens`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${appJwt}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    if (!response.ok) {
      const errorText = await response.text();
      throw new BadRequestException(`Unable to create GitHub installation token: ${errorText}`);
    }
    const data = (await response.json()) as { token?: string };
    if (!data.token) throw new BadRequestException('GitHub installation token missing in response');
    return data.token;
  }

  private async getRepo(owner: string, repo: string, token: string): Promise<void> {
    const response = await this.githubGet(`/repos/${owner}/${repo}`, token);
    if (!response.ok) {
      const errorText = await response.text();
      throw new BadRequestException(`Repository is not accessible: ${errorText}`);
    }
  }

  private async getBranch(owner: string, repo: string, branch: string, token: string): Promise<void> {
    const response = await this.githubGet(`/repos/${owner}/${repo}/branches/${encodeURIComponent(branch)}`, token);
    if (!response.ok) {
      const errorText = await response.text();
      throw new BadRequestException(`Branch \"${branch}\" not found: ${errorText}`);
    }
  }

  private async getWorkflowFile(owner: string, repo: string, workflowPath: string, branch: string, token: string): Promise<void> {
    const encodedPath = workflowPath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    const response = await this.githubGet(`/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`, token);
    if (!response.ok) {
      const errorText = await response.text();
      throw new BadRequestException(`Workflow file \"${workflowPath}\" not found on branch \"${branch}\": ${errorText}`);
    }
  }

  private githubGet(path: string, token: string): Promise<Response> {
    return fetch(`https://api.github.com${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
  }

  private base64UrlEncode(value: string): string {
    return Buffer.from(value).toString('base64url');
  }

  private base64UrlEncodeBuffer(value: Buffer): string {
    return value.toString('base64url');
  }
}
