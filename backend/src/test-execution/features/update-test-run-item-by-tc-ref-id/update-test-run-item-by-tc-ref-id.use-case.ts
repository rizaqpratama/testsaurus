import { Injectable } from '@nestjs/common';
import { AuditActor } from '../../../audit-log/audit-log.service';
import { UpdateTestRunItemDto } from '../../../test-runs/dto/update-test-run-item.dto';
import { TestRunItemUpdateResult, ItemUpdateAuthContext, JWT_ITEM_UPDATE_CONTEXT } from '../../domain/test-run-support';
import { ManualExecutionState } from '../../domain/manual-execution-state';

@Injectable()
export class UpdateTestRunItemByTcRefIdUseCase {
  constructor(
    private readonly manualState: ManualExecutionState,
  ) {}

  async execute(input: { testRunId: number; executionId: number; tcRefId: string; dto: UpdateTestRunItemDto; actor?: AuditActor; auth?: ItemUpdateAuthContext }): Promise<TestRunItemUpdateResult> {
    const { testRunId, executionId, tcRefId, dto, actor = { id: null, sub: null }, auth = JWT_ITEM_UPDATE_CONTEXT } = input;
    const item = await this.manualState.resolveExecutableItemByTcRefId(testRunId, executionId, tcRefId);
    return this.manualState.applyItemUpdate(item, dto, actor, auth);
  }
}
