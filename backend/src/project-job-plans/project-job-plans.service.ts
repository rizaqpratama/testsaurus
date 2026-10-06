import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  JOB_PLAN_LEGACY_TAGS_KEY,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  normalizeJobRoutingGroups,
  sanitizeJobPlanDocument,
  type JobPlanDocument,
  type ProjectJobPlan as ProjectJobPlanDto,
} from '@testsaurus/shared';
import { Tag } from '../tags/tag.entity';
import { ProjectJobPlan } from './project-job-plan.entity';
import {
  CreateProjectJobPlanDto,
  ImportProjectJobPlanDto,
  UpdateProjectJobPlanDto,
} from './dto/job-plan.dto';
import {
  normalizeJobPlanAutomation,
  importJobPlanYaml,
  serializeJobPlanYaml,
  validateJobPlanDocument,
} from './job-plan.serializer';

@Injectable()
export class ProjectJobPlansService {
  constructor(
    @InjectRepository(ProjectJobPlan)
    private readonly repo: Repository<ProjectJobPlan>,
    @InjectRepository(Tag)
    private readonly tagRepo: Repository<Tag>,
  ) {}

  async findAll(projectId: number): Promise<ProjectJobPlanDto[]> {
    const rows = await this.repo.find({
      where: { projectId },
      order: { key: 'ASC' },
    });
    return rows.map((row) => this.toDto(row));
  }

  async findOne(projectId: number, id: number): Promise<ProjectJobPlanDto> {
    const row = await this.repo.findOne({ where: { id, projectId } });
    if (!row) throw new NotFoundException(`Job plan #${id} not found`);
    return this.toDto(row);
  }

  async findEntity(projectId: number, id: number): Promise<ProjectJobPlan> {
    const row = await this.repo.findOne({ where: { id, projectId } });
    if (!row) throw new NotFoundException(`Job plan #${id} not found`);
    return row;
  }

  async create(projectId: number, dto: CreateProjectJobPlanDto): Promise<ProjectJobPlanDto> {
    const key = dto.key.trim();
    const document = await this.validatePreparedDocument(projectId, key, dto.document);
    await this.assertKeyAvailable(projectId, key);
    const saved = await this.repo.save(this.repo.create({ projectId, key, document }));
    return this.toDto(saved);
  }

  async update(projectId: number, id: number, dto: UpdateProjectJobPlanDto): Promise<ProjectJobPlanDto> {
    const row = await this.findEntity(projectId, id);
    const nextKey = dto.key?.trim() ?? row.key;
    const nextDocument = await this.validatePreparedDocument(projectId, nextKey, dto.document ?? row.document);
    if (nextKey !== row.key) {
      await this.assertKeyAvailable(projectId, nextKey, id);
    }
    row.key = nextKey;
    row.document = nextDocument;
    return this.toDto(await this.repo.save(row));
  }

  async remove(projectId: number, id: number): Promise<void> {
    const row = await this.findEntity(projectId, id);
    await this.repo.remove(row);
  }

  async import(projectId: number, dto: ImportProjectJobPlanDto): Promise<ProjectJobPlanDto> {
    const parsed = importJobPlanYaml(dto.yaml, dto.key?.trim());
    await this.assertKeyAvailable(projectId, parsed.key);
    const document = await this.validatePreparedDocument(projectId, parsed.key, parsed.document, {
      requireJobTags: false,
    });
    const saved = await this.repo.save(this.repo.create({
      projectId,
      key: parsed.key,
      document,
    }));
    return this.toDto(saved);
  }

  async exportYaml(projectId: number, id: number): Promise<string> {
    const row = await this.findEntity(projectId, id);
    return serializeJobPlanYaml(row.key, row.document);
  }

  async resolveDispatchPayload(
    projectId: number,
    jobPlanId: number | null | undefined,
  ): Promise<{ key: string; yaml: string; document: JobPlanDocument } | null> {
    if (!jobPlanId) return null;
    const row = await this.findEntity(projectId, jobPlanId);
    const document = normalizeJobPlanAutomation(sanitizeJobPlanDocument(row.document));
    return {
      key: row.key,
      yaml: serializeJobPlanYaml(row.key, document),
      document,
    };
  }

  async findDocumentByKey(projectId: number, key: string): Promise<JobPlanDocument | null> {
    const normalizedKey = key.trim();
    if (!normalizedKey) return null;
    const row = await this.repo.findOne({ where: { projectId, key: normalizedKey } });
    if (!row) return null;
    return normalizeJobPlanAutomation(sanitizeJobPlanDocument(row.document));
  }

  private async projectTagIds(projectId: number): Promise<Set<number>> {
    const tags = await this.tagRepo.find({ where: { projectId }, select: ['id'] });
    return new Set(tags.map((tag) => tag.id));
  }

  private async validatePreparedDocument(
    projectId: number,
    key: string,
    document: JobPlanDocument,
    options: { requireJobTags?: boolean } = {},
  ): Promise<JobPlanDocument> {
    const shaped = this.prepareDocument(projectId, key, document);
    const projectTagIds = await this.projectTagIds(projectId);
    validateJobPlanDocument(key, shaped, {
      projectTagIds,
      requireJobTags: options.requireJobTags !== false,
    });
    return shaped;
  }

  private prepareDocument(projectId: number, key: string, document: JobPlanDocument): JobPlanDocument {
    return this.normalizeDocument(key, { ...document, id: String(projectId) });
  }

  private normalizeDocument(key: string, document: JobPlanDocument): JobPlanDocument {
    const projectId = document.id.trim();
    const env = document.env
      .map((entry) => ({ key: entry.key.trim(), value: entry.value ?? '' }))
      .filter((entry) => entry.key !== JOB_PLAN_TESTSAURUS_PLAN_KEY);
    const projectIdIndex = env.findIndex((entry) => entry.key === 'NV_QA_PROJECT_ID');
    if (projectIdIndex >= 0) env[projectIdIndex] = { key: 'NV_QA_PROJECT_ID', value: projectId };
    else env.push({ key: 'NV_QA_PROJECT_ID', value: projectId });
    const normalized: JobPlanDocument = sanitizeJobPlanDocument({
      dialect: 'python',
      id: projectId,
      name: key.trim(),
      env,
      branches: document.branches.map((branch) => ({
        branchName: branch.branchName.trim(),
        ...(branch.automationMode ? { automationMode: branch.automationMode } : {}),
        jobs: branch.jobs.map((job) => {
          const queue = job.queue?.trim();
          return {
            name: job.name.trim(),
            phase: job.phase.trim() || 'P2',
            routingGroups: normalizeJobRoutingGroups(job),
            ...(queue ? { queue } : {}),
            env: job.env
              .map((entry) => ({ key: entry.key.trim(), value: entry.value ?? '' }))
              .filter((entry) => entry.key !== JOB_PLAN_TESTSAURUS_PLAN_KEY
                && entry.key !== JOB_PLAN_LEGACY_TAGS_KEY),
          };
        }),
      })),
    });
    return normalizeJobPlanAutomation(normalized);
  }

  private async assertKeyAvailable(projectId: number, key: string, excludeId?: number): Promise<void> {
    const existing = await this.repo.findOne({ where: { projectId, key } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException(`Job plan key ${key} already exists in this project`);
    }
  }

  private toDto(row: ProjectJobPlan): ProjectJobPlanDto {
    return {
      id: row.id,
      projectId: row.projectId,
      key: row.key,
      document: normalizeJobPlanAutomation(sanitizeJobPlanDocument(row.document)),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
