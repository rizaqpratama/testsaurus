import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { StorageService } from '../../../platform/public/storage.service';
import { extractRawContent } from '../../../test-management/public/gherkin';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { TestRun } from '../../domain/test-run.entity';
import { ManualExecutionState } from '../../domain/manual-execution-state';

@Injectable()
export class RemoveTestRunItemUseCase {
  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly storage: StorageService,
    private readonly manualState: ManualExecutionState,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { itemId: number; actor?: AuditActor }): Promise<void> {
    const { itemId, actor = { id: null, sub: null } } = input;
    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'artifacts'],
    });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    if (item.testRun.executionMode === 'automated') {
      throw new BadRequestException('Automated execution history cannot be changed; edit the next-execution configuration instead');
    }
    const isOutlineParent = item.parentOutlineId == null
      && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
    if (isOutlineParent || item.parentOutlineId != null) {
      throw new BadRequestException(
        'Scenario Outline parents and rows cannot be removed individually from a manual execution',
      );
    }

    const { testRunId, testCaseId } = item;
    const projectId = item.testRun.projectId;

    const executionId = item.testRunExecutionId;
    for (const artifact of item.artifacts) {
      await this.storage.delete(artifact.storedName);
    }
    await this.itemRepo.remove(item);
    if (executionId) {
      const execution = await this.executionRepo.findOne({ where: { id: executionId } });
      if (execution) {
        const remainingItems = await this.itemRepo.find({ where: { testRunExecutionId: executionId } });
        await this.manualState.reconcileManualExecutionState(item.testRun, execution, remainingItems);
      }
    }

    this.auditLog?.log('TestRun', testRunId, projectId, 'updated', actor, {
      action: 'remove_item',
      removedTestCaseId: testCaseId,
    });
  }
}
