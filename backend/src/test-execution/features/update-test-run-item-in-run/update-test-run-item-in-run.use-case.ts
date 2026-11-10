import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { UpdateTestRunItemDto } from '../../domain/update-test-run-item.dto';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { TestRunItemUpdateResult, ItemUpdateAuthContext, JWT_ITEM_UPDATE_CONTEXT } from '../../domain/test-run-support';
import { TestRunReader } from '../../domain/test-run-reader';
import { ManualExecutionState } from '../../domain/manual-execution-state';

@Injectable()
export class UpdateTestRunItemInRunUseCase {
  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    private readonly reader: TestRunReader,
    private readonly manualState: ManualExecutionState,
  ) {}

  async execute(input: { testRunId: number; itemId: number; dto: UpdateTestRunItemDto; actor?: AuditActor; auth?: ItemUpdateAuthContext }): Promise<TestRunItemUpdateResult> {
    const { testRunId, itemId, dto, actor = { id: null, sub: null }, auth = JWT_ITEM_UPDATE_CONTEXT } = input;
    const item = await this.reader.withLiveCatalogItems(() => this.itemRepo.findOne({
      where: { id: itemId, testRunId },
      relations: ['artifacts'],
    }), 0);
    if (!item) {
      throw new NotFoundException(`Test run item #${itemId} not found for run #${testRunId}`);
    }

    return this.manualState.applyItemUpdate(item, dto, actor, auth);
  }
}
