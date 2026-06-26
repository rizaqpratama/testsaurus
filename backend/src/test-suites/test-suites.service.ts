import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuite } from './test-suite.entity';
import { CreateTestSuiteDto } from './dto/create-test-suite.dto';
import { UpdateTestSuiteDto } from './dto/update-test-suite.dto';
import { UpsertTestSuiteWorkflowDto } from './dto/upsert-test-suite-workflow.dto';
import { UpsertTestSuiteBambooPlanDto } from './dto/upsert-test-suite-bamboo-plan.dto';
import { TestSuiteWorkflow } from './test-suite-workflow.entity';
import { TestSuiteBambooPlan } from './test-suite-bamboo-plan.entity';

@Injectable()
export class TestSuitesService {
  constructor(
    @InjectRepository(TestSuite)
    private readonly repo: Repository<TestSuite>,
    @InjectRepository(TestSuiteWorkflow)
    private readonly workflowRepo: Repository<TestSuiteWorkflow>,
    @InjectRepository(TestSuiteBambooPlan)
    private readonly bambooPlanRepo: Repository<TestSuiteBambooPlan>,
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
    const suite = this.repo.create({
      ...dto,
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
    Object.assign(suite, dto);
    return this.repo.save(suite);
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
      githubRepoName: dto.githubRepoName?.trim() || null,
      defaultBranch: dto.defaultBranch?.trim() || null,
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
    if (dto.githubRepoName !== undefined) workflow.githubRepoName = dto.githubRepoName.trim() || null;
    if (dto.defaultBranch !== undefined) workflow.defaultBranch = dto.defaultBranch.trim() || null;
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

  private normalizeWorkflowPath(path: string): string {
    const value = path.trim().replace(/^\/+/, '');
    if (!value) return value;
    if (value.startsWith('.github/workflows/')) return value;
    return `.github/workflows/${value}`;
  }

}
