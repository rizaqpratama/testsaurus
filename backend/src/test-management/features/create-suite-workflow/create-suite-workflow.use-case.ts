import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuiteWorkflow } from '../../../test-suites/test-suite-workflow.entity';
import { TestSuite } from '../../../test-suites/test-suite.entity';
import { normalizeWorkflowPath, requireSuite } from '../../domain/suite-rules';
import { UpsertTestSuiteWorkflowDto } from './upsert-test-suite-workflow.dto';

@Injectable()
export class CreateSuiteWorkflowUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>, @InjectRepository(TestSuiteWorkflow) private readonly workflowRepo: Repository<TestSuiteWorkflow>) {}

  async execute(input: { projectId: number; suiteId: number; dto: UpsertTestSuiteWorkflowDto }): Promise<TestSuiteWorkflow> {
    const { projectId, suiteId, dto } = input;
    await requireSuite(this.repo, projectId, suiteId);
    const workflowFile = normalizeWorkflowPath(dto.workflowFile);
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
}
