import { randomUUID } from 'node:crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';
import type { ExecutionLayout } from '@testsaurus/shared';

/** Materialize legacy identities before exposing bookmarked job routes. */
export class PersistExecutionLayoutJobIds1791700000000 implements MigrationInterface {
  name = 'PersistExecutionLayoutJobIds1791700000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const configs: Array<{ testRunId: number; executionLayout: ExecutionLayout }> = await queryRunner.query(
      'SELECT "testRunId", "executionLayout" FROM test_run_automation_configs WHERE "executionLayout" IS NOT NULL FOR UPDATE',
    );
    for (const config of configs) {
      const ids = new Set<string>();
      let changed = false;
      const jobs = config.executionLayout.jobs.map((job) => {
        let id = job.id?.trim();
        if (!id || ids.has(id)) id = `job-${randomUUID()}`;
        ids.add(id);
        if (id !== job.id) changed = true;
        return { ...job, id };
      });
      if (changed) await queryRunner.query(
        'UPDATE test_run_automation_configs SET "executionLayout" = $1::jsonb, version = version + 1, "updatedAt" = NOW() WHERE "testRunId" = $2',
        [JSON.stringify({ ...config.executionLayout, jobs }), config.testRunId],
      );
    }
  }

  async down(): Promise<void> {
    // Retain persisted identities: removing them would invalidate saved links.
  }
}
