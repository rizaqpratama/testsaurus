import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { TestRun } from '../../domain/test-run.entity';
import { ExecutionPlanning } from '../../domain/execution-planning';

@Injectable()
export class RemoveOutlineExecutionItemUseCase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly planning: ExecutionPlanning,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { runId: number; executionId: number; itemId: number; actor?: AuditActor }): Promise<void> {
    const { runId, executionId, itemId, actor = { id: null, sub: null } } = input;
    await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      if (run.executionMode !== 'automated') {
        throw new BadRequestException('Outline row membership is only available for automated runs');
      }
      const execution = await em.findOne(TestRunExecution, {
        where: { id: executionId, testRunId: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!execution) throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
      this.planning.assertDraftExecution(execution);
      const item = await em.findOne(TestRunItem, { where: { id: itemId, testRunId: runId, testRunExecutionId: executionId } });
      if (!item) throw new NotFoundException(`Execution item #${itemId} not found`);
      if (item.parentOutlineId == null || item.outlineIdx == null) {
        throw new BadRequestException('Only outline child items can be removed from execution membership');
      }
      await em.delete(TestRunItem, { id: itemId });
    });
    this.auditLog?.log('TestRun', runId, null, 'updated', actor, {
      action: 'outline_execution_item_removed',
      executionId,
      itemId,
    });
  }
}
