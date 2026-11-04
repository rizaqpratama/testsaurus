import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuiteWorkflow } from '../../../test-suites/test-suite-workflow.entity';
import { TestSuite } from '../../../test-suites/test-suite.entity';
import { requireSuite } from '../../domain/suite-rules';


@Injectable()
export class DeleteSuiteWorkflowUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>, @InjectRepository(TestSuiteWorkflow) private readonly workflowRepo: Repository<TestSuiteWorkflow>) {}

  async execute(input: { projectId: number; suiteId: number; workflowId: number }): Promise<void> {
    const { projectId, suiteId, workflowId } = input;
    await requireSuite(this.repo, projectId, suiteId);
    const workflow = await this.workflowRepo.findOne({ where: { id: workflowId, suiteId } });
    if (!workflow) throw new NotFoundException(`Workflow #${workflowId} not found`);
    await this.workflowRepo.remove(workflow);
  }
}
