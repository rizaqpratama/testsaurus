import { Injectable, Logger } from '@nestjs/common';
import { TEST_CASE_TRASH_PURGE_JOB_TYPE } from '@testsaurus/shared';
import { TaskExecutor } from '../scheduler/task-executor.interface';
import { TestCaseTrashService } from './test-case-trash.service';

@Injectable()
export class TestCaseTrashPurgeExecutor implements TaskExecutor {
  readonly type = TEST_CASE_TRASH_PURGE_JOB_TYPE;
  private readonly logger = new Logger(TestCaseTrashPurgeExecutor.name);

  constructor(private readonly trash: TestCaseTrashService) {}

  async execute(): Promise<{ purged: number }> {
    const purged = await this.trash.purgeExpired();
    this.logger.log(`Purged ${purged} expired trashed test case(s)`);
    return { purged };
  }
}
