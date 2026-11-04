import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { requireSuite } from '../../domain/suite-rules';
import { TestSuiteWorkflow } from '../../domain/test-suite-workflow.entity';
import { TestSuite } from '../../domain/test-suite.entity';


@Injectable()
export class ListSuiteWorkflowsUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>, @InjectRepository(TestSuiteWorkflow) private readonly workflowRepo: Repository<TestSuiteWorkflow>) {}

  async execute(input: { projectId: number; suiteId: number }): Promise<TestSuiteWorkflow[]> {
    const { projectId, suiteId } = input;
    await requireSuite(this.repo, projectId, suiteId);
    return this.workflowRepo.find({ where: { suiteId }, order: { isDefault: 'DESC', name: 'ASC' } });
  }
}
