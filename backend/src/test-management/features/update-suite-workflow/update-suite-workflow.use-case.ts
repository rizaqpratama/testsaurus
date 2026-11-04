import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuiteWorkflow } from '../../../test-suites/test-suite-workflow.entity';
import { TestSuite } from '../../../test-suites/test-suite.entity';
import { normalizeWorkflowPath, requireSuite } from '../../domain/suite-rules';
import { UpsertTestSuiteWorkflowDto } from './upsert-test-suite-workflow.dto';

@Injectable()
export class UpdateSuiteWorkflowUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>, @InjectRepository(TestSuiteWorkflow) private readonly workflowRepo: Repository<TestSuiteWorkflow>) {}

  async execute(input: { projectId: number; suiteId: number; workflowId: number; dto: Partial<UpsertTestSuiteWorkflowDto> }): Promise<TestSuiteWorkflow> {
    const { projectId, suiteId, workflowId, dto } = input;
    await requireSuite(this.repo, projectId, suiteId);
    const workflow = await this.workflowRepo.findOne({ where: { id: workflowId, suiteId } });
    if (!workflow) throw new NotFoundException(`Workflow #${workflowId} not found`);
    if (dto.name !== undefined) workflow.name = dto.name.trim();
    if (dto.workflowFile !== undefined) workflow.workflowFile = normalizeWorkflowPath(dto.workflowFile);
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
}
