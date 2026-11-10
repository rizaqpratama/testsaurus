import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  HUNG_BUILD_CLEANUP_JOB_TYPE,
  parseHungBuildCleanupPayload,
  type HungBuildCleanupResult,
} from '@testsaurus/shared';
import { TaskExecutor, type ExecutionContext } from '../../../platform/public/task-executor.interface';

const BATCH_SIZE = 100;
const IN_FLIGHT_STATUSES = ['pending', 'running', 'ingesting'];
// Both age and inactivity must exceed the threshold. In particular, a recent
// ingest/correlation update protects an older execution from cleanup.
const STALE_EXECUTION = `e.status = ANY($1::text[])
  AND e."finishedAt" IS NULL
  AND COALESCE(e."startedAt", e."createdAt") < $2
  AND e."updatedAt" < $2`;

@Injectable()
export class HungBuildCleanupExecutor implements TaskExecutor {
  readonly type = HUNG_BUILD_CLEANUP_JOB_TYPE;
  private readonly logger = new Logger(HungBuildCleanupExecutor.name);

  constructor(private readonly dataSource: DataSource) {}

  async execute(payload: unknown, context: ExecutionContext): Promise<HungBuildCleanupResult> {
    const { maxAgeHours } = parseHungBuildCleanupPayload(payload);
    // Global cleanup must not be invoked through a project-scoped schedule.
    const [schedule] = await this.dataSource.query(
      `SELECT id FROM schedules WHERE id = $1 AND "jobType" = $2 AND "projectId" IS NULL`,
      [context.scheduleId, this.type],
    );
    if (!schedule) throw new Error('Hung build cleanup requires a global schedule');

    const cutoff = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000);
    const result: HungBuildCleanupResult = {
      scanned: 0, timedOut: 0, skipped: 0, currentRunsUpdated: 0,
      maxAgeHours, cutoff: cutoff.toISOString(),
    };
    let cursor = 0;
    while (true) {
      const candidates: { id: number; testRunId: number }[] = await this.dataSource.query(
        `SELECT e.id, e."testRunId" FROM test_run_executions e
         JOIN test_runs r ON r.id = e."testRunId"
         WHERE r."executionMode" = 'automated' AND ${STALE_EXECUTION} AND e.id > $3
         ORDER BY e.id LIMIT $4`,
        [IN_FLIGHT_STATUSES, cutoff, cursor, BATCH_SIZE],
      );
      if (!candidates.length) break;
      for (const candidate of candidates) {
        const outcome = await this.dataSource.transaction(async (em) => {
          // Match dispatch's run-then-execution lock order. Skip locked rows so
          // ingest or another cleanup worker can finish without being blocked.
          const [run] = await em.query(
            `SELECT id, "projectId", "currentExecutionId" FROM test_runs
             WHERE id = $1 AND "executionMode" = 'automated' FOR UPDATE SKIP LOCKED`,
            [candidate.testRunId],
          );
          if (!run) return null;
          const [execution] = await em.query(
            `SELECT e.id, e.status, e."executionIndex" FROM test_run_executions e
             WHERE ${STALE_EXECUTION} AND e.id = $3 AND e."testRunId" = $4
             FOR UPDATE SKIP LOCKED`,
            [IN_FLIGHT_STATUSES, cutoff, candidate.id, candidate.testRunId],
          );
          if (!execution) return null;

          const finishedAt = new Date();
          await em.query(
            `UPDATE test_run_executions SET status = 'timed_out', "finishedAt" = $2, "updatedAt" = $2
             WHERE id = $1`,
            [execution.id, finishedAt],
          );
          const isCurrent = run.currentExecutionId === execution.id;
          if (isCurrent) {
            await em.query(
              `UPDATE test_runs SET status = 'timed_out', "finishedAt" = $3, "updatedAt" = $3
               WHERE id = $1 AND "currentExecutionId" = $2`,
              [run.id, execution.id, finishedAt],
            );
          }
          // Keep the reason durable and atomic with the status change. Scenario
          // results, artifacts, GitHub identifiers and callbacks are preserved.
          await em.query(
            `INSERT INTO audit_logs ("entityType", "entityId", "projectId", action, "actorId", "actorSub", diff)
             VALUES ('TestRun', $1, $2, 'updated', NULL, 'scheduled hung build cleanup', $3::jsonb)`,
            [run.id, run.projectId, JSON.stringify({
              action: 'scheduled_hung_build_cleanup',
              reason: `Automated build exceeded ${maxAgeHours} hours with no recent update or completion`,
              executionId: execution.id,
              executionIndex: execution.executionIndex,
              scheduleId: context.scheduleId,
              scheduleExecutionId: context.executionId,
              maxAgeHours,
              cutoff: result.cutoff,
              changes: { status: { old: execution.status, new: 'timed_out' } },
            })],
          );
          return { isCurrent };
        });
        result.scanned++;
        if (outcome) {
          result.timedOut++;
          if (outcome.isCurrent) result.currentRunsUpdated++;
        } else {
          result.skipped++;
        }
      }
      cursor = candidates[candidates.length - 1].id;
    }
    this.logger.log(`[${context.executionId}] Timed out ${result.timedOut} stale builds; skipped ${result.skipped}`);
    return result;
  }
}
