import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AutomationRepairSettings } from '@testsaurus/shared';
import { Project } from '../projects/project.entity';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
import { AutomationRepairSettingsEntity, AutomationRepairWorker } from './automation-repair-settings.entity';
import { UpdateAutomationRepairSettingsDto } from './dto/update-automation-repair-settings.dto';
import { AutomationRepairGithubClient, REPAIR_REPOSITORY } from './automation-repair-github.client';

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
  ) {}

  async get(projectId: number): Promise<AutomationRepairSettings> {
    if (!await this.projects.existsBy({ id: projectId })) throw new NotFoundException('Project not found');
    const config = await this.getStored(projectId);
    const worker = await this.workers.findOne({ where: { repository: REPAIR_REPOSITORY }, order: { lastSeenAt: 'DESC' } });
    return {
      projectId, repository: REPAIR_REPOSITORY,
      enabled: config?.enabled ?? true,
      baseBranch: config?.baseBranch ?? 'master',
      sourceMode: config?.sourceMode ?? 'latest_branch',
      autoPublishDraft: config?.autoPublishDraft ?? false,
      publisherTokenConfigured: Boolean(config?.publisherToken),
      encryptionReady: this.crypto.isReady(),
      workerOnline: Boolean(worker && Date.now() - worker.lastSeenAt.getTime() < 30_000),
      workerLastSeenAt: worker?.lastSeenAt.toISOString() ?? null,
    };
  }

  async update(projectId: number, dto: UpdateAutomationRepairSettingsDto): Promise<AutomationRepairSettings> {
    await this.get(projectId);
    if (!validRepairBranch(dto.baseBranch)) throw new BadRequestException('Enter a valid Git branch name');
    if (dto.clearPublisherToken && dto.publisherToken) throw new BadRequestException('Cannot replace and remove the publishing credential together');
    const config = await this.getStored(projectId) ?? this.settings.create({ projectId, publisherToken: null });
    if (dto.publisherToken !== undefined) {
      this.crypto.assertReady();
      const token = dto.publisherToken.trim();
      if (!token || /\s/.test(token)) throw new BadRequestException('Enter a valid GitHub token');
      try {
        await this.github.request(token, '');
      } catch {
        throw new BadRequestException('GitHub repository access could not be verified. Check the token and organization approval.');
      }
      config.publisherToken = this.crypto.encrypt('github_repair', token);
    }
    if (dto.clearPublisherToken) config.publisherToken = null;
    if (dto.autoPublishDraft && !config.publisherToken) throw new BadRequestException('Save a GitHub publishing credential before enabling automatic draft PRs');
    config.enabled = dto.enabled;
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

  async recordWorker(workerId: string): Promise<void> {
    await this.workers.upsert({ workerId, repository: REPAIR_REPOSITORY, lastSeenAt: new Date() }, ['workerId']);
  }

  private getStored(projectId: number) {
    return this.settings.createQueryBuilder('settings').addSelect('settings.publisherToken')
      .where('settings.projectId = :projectId', { projectId }).getOne();
  }
}
