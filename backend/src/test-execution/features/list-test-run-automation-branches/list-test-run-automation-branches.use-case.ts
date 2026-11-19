import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CatalogDiscoveryFacade } from '../../../test-management/public/catalog-discovery.facade';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { TestRun } from '../../domain/test-run.entity';

@Injectable()
export class ListTestRunAutomationBranchesUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    private readonly catalog: ExecutionCatalogFacade,
    private readonly catalogDiscovery: CatalogDiscoveryFacade,
  ) {}

  async execute(input: { id: number; workflowId: number; userId: number | null }) {
    const { id, workflowId, userId } = input;
    const run = await this.runRepo.findOne({ where: { id } });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    if (run.executionMode !== 'automated' || !run.testSuiteId) {
      throw new BadRequestException('Branch discovery is only available for configured automated test runs');
    }
    const workflow = await this.catalog.workflow(workflowId, run.testSuiteId);
    if (!workflow) throw new NotFoundException(`Workflow #${workflowId} not found for this test run`);
    const repoName = workflow.githubRepoName?.trim();
    if (!repoName) throw new BadRequestException('Workflow GitHub repository is not configured');
    if (!userId) throw new BadRequestException('Authenticated user is required to list GitHub branches');
    return this.catalogDiscovery.listBranches(run.projectId, repoName, userId);
  }
}
