import { Injectable, Logger } from '@nestjs/common';
import { TEST_CASE_TRASH_PURGE_JOB_TYPE } from '@testsaurus/shared';
import { TaskExecutor } from '../../platform/public/task-executor.interface';
import { TestCasePurge } from '../domain/trash/test-case-purge';

@Injectable()
export class TestCaseTrashPurgeExecutor implements TaskExecutor {
  readonly type = TEST_CASE_TRASH_PURGE_JOB_TYPE;
  private readonly logger = new Logger(TestCaseTrashPurgeExecutor.name);

  constructor(private readonly purge: TestCasePurge) {}

  async execute(): Promise<{ purged: number }> {
    const purged = await this.purge.purgeExpired();
    this.logger.log(`Purged ${purged} expired trashed test case(s)`);
    return { purged };
  }
}
