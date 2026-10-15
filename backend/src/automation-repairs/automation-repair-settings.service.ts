import { nextRepairSchedule } from './automation-repair-schedule';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AutomationRepairSettings } from '@testsaurus/shared';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { validRepairRepository } from './automation-repair-repository';
import { Project } from '../projects/project.entity';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
import { AutomationRepairSettingsEntity, AutomationRepairWorker } from './automation-repair-settings.entity';
import { UpdateAutomationRepairSettingsDto } from './dto/update-automation-repair-settings.dto';
import { AutomationRepairWorkerPolicy } from './automation-repair-worker-policy';
import { AutomationRepairGithubClient } from './automation-repair-github.client';

export function validRepairBranch(branch: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/.test(branch)
    && !branch.includes('..') && !branch.includes('//')
    && !branch.endsWith('/') && !branch.endsWith('.')
    && branch.split('/').every((part) => !part.startsWith('.') && !part.endsWith('.lock'));
}

@Injectable()
export class AutomationRepairSettingsService {
  constructor(
    @InjectRepository(AutomationRepairSettingsEntity) private readonly settings: Repository<AutomationRepairSettingsEntity>,
    @InjectRepository(AutomationRepairWorker) private readonly workers: Repository<AutomationRepairWorker>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly crypto: IntegrationCredentialsCryptoService,
    private readonly github: AutomationRepairGithubClient,
    @InjectRepository(TestSuiteWorkflow) private readonly workflows: Repository<TestSuiteWorkflow>,
    @InjectRepository(TestRunExecution) private readonly executions: Repository<TestRunExecution>,
    private readonly workerPolicy: AutomationRepairWorkerPolicy,
  ) {}

  async get(projectId: number): Promise<AutomationRepairSettings> {
    const project = await this.projects.findOneBy({ id: projectId });
    if (!project) throw new NotFoundException('Project not found');
    const [config, workflows, executionRepos, workers] = await Promise.all([
      this.getStored(projectId),
      this.workflows.find({ where: { suite: { projectId } } }),
      this.executions.createQueryBuilder('execution').innerJoin('execution.testRun', 'run')
        .select('execution.githubRepoOwner', 'owner').addSelect('execution.githubRepoName', 'name')
        .where('run.projectId = :projectId', { projectId }).distinct(true).getRawMany<{ owner: string; name: string }>(),
      this.workers.find({ order: { lastSeenAt: 'DESC' } }),
    ]);
    const repositories = [...new Set([
      ...workflows.filter((workflow) => project.githubRepoOwner && workflow.githubRepoName).map((workflow) => `${project.githubRepoOwner}/${workflow.githubRepoName}`),
      ...executionRepos.filter((repo) => repo.owner && repo.name).map((repo) => `${repo.owner}/${repo.name}`),
    ].filter(validRepairRepository))].sort();
    const worker = this.workerPolicy.servesProject(projectId, repositories) ? workers.find((candidate) => candidate.allowedRepositories === null
      || repositories.length === 0 || candidate.allowedRepositories?.some((allowed) => repositories.some((repo) => repo.toLowerCase() === allowed.toLowerCase()))) : undefined;

    return {
      projectId, repositories, evidenceProtocolReady: process.env.AUTOMATION_REPAIR_EVIDENCE_RELEASE_READY === 'true',
      baseBranch: config?.baseBranch ?? '',
      sourceMode: config?.sourceMode ?? 'latest_branch',
      autoPublishDraft: config?.autoPublishDraft ?? false,
      queueMode: config?.queueMode ?? 'manual', dailyTime: config?.dailyTime ?? '02:00', timeZone: config?.timeZone ?? 'UTC',
      nextScheduledAt: config?.nextScheduledAt?.toISOString() ?? null,
      lastScheduledAt: config?.lastScheduledAt?.toISOString() ?? null, scheduleError: config?.scheduleError ?? null,
      publisherTokenConfigured: Boolean(config?.publisherToken),
      encryptionReady: this.crypto.isReady(),
      workerOnline: Boolean(worker && Date.now() - worker.lastSeenAt.getTime() < 30_000),
      workerLastSeenAt: worker?.lastSeenAt.toISOString() ?? null,
    };
  }

  async update(projectId: number, dto: UpdateAutomationRepairSettingsDto, userId?: number): Promise<AutomationRepairSettings> {
    await this.get(projectId);
    if (dto.baseBranch && !validRepairBranch(dto.baseBranch)) throw new BadRequestException('Enter a valid Git branch name');
    if (dto.clearPublisherToken && dto.publisherToken) throw new BadRequestException('Cannot replace and remove the publishing credential together');
    const config = await this.getStored(projectId) ?? this.settings.create({ projectId, publisherToken: null });
    if (dto.publisherToken !== undefined) {
      this.crypto.assertReady();
      const token = dto.publisherToken.trim();
      if (!token || /\s/.test(token)) throw new BadRequestException('Enter a valid GitHub token');
      try {
        await this.github.verifyToken(token);
      } catch {
        throw new BadRequestException('GitHub token could not be verified. Check the token and its expiry. Repository access is checked when publishing.');
      }
      config.publisherToken = this.crypto.encrypt('github_repair', token);
    }
    if (dto.clearPublisherToken) config.publisherToken = null;
    if (dto.autoPublishDraft && !config.publisherToken) throw new BadRequestException('Save a GitHub publishing credential before enabling automatic draft PRs');
    const queueMode = dto.queueMode ?? config.queueMode ?? 'manual';
    const dailyTime = dto.dailyTime ?? config.dailyTime ?? '02:00';
    const timeZone = dto.timeZone ?? config.timeZone ?? 'UTC';
    let next: Date;
    try { next = nextRepairSchedule(dailyTime, timeZone, new Date()); }
    catch { throw new BadRequestException('Enter a valid daily time and IANA timezone, for example 02:00 and Asia/Jakarta'); }
    if (queueMode === 'daily' && !userId && !config.scheduledByUserId) throw new BadRequestException('A schedule owner is required');
    if (queueMode !== config.queueMode || dailyTime !== config.dailyTime || timeZone !== config.timeZone || !config.nextScheduledAt) {
      config.nextScheduledAt = queueMode === 'daily' ? next : null;
      config.scheduleError = null;
    }
    if (queueMode === 'daily' && userId) config.scheduledByUserId = userId;
    Object.assign(config, { queueMode, dailyTime, timeZone });
    config.baseBranch = dto.baseBranch;
    config.sourceMode = dto.sourceMode;
    config.autoPublishDraft = dto.autoPublishDraft;
    await this.settings.save(config);
    return this.get(projectId);
  }

  async publisherToken(projectId: number): Promise<string | null> {
    const config = await this.getStored(projectId);
    return config?.publisherToken ? this.crypto.decrypt('github_repair', config.publisherToken) : null;
  }

  async recordWorker(workerId: string, allowedRepositories?: string[] | null): Promise<void> {
    if (allowedRepositories === undefined) {
      await this.workers.update({ workerId }, { lastSeenAt: new Date() });
      return;
    }
    const capability = { allowedRepositories, repository: allowedRepositories?.length === 1 ? allowedRepositories[0] : '*' };
    await this.workers.upsert({ workerId, lastSeenAt: new Date(), ...capability }, ['workerId']);
  }

  private getStored(projectId: number) {
    return this.settings.createQueryBuilder('settings').addSelect('settings.publisherToken')
      .where('settings.projectId = :projectId', { projectId }).getOne();
  }
}
