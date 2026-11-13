import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  GITHUB_BUILD_RECONCILE_JOB_TYPE,
  parseGithubBuildReconcilePayload,
  type GithubBuildReconcileResult,
} from '@testsaurus/shared';
import { TaskExecutor, type ExecutionContext } from '../../../platform/public/task-executor.interface';
import { GithubBuilds } from '../../domain/github-builds';

const BATCH_SIZE = 100;
const ACTIVE_STATUSES = ['pending', 'running', 'stopping'];

@Injectable()
export class ReconcileFinishedGithubBuildsExecutor implements TaskExecutor {
  readonly type = GITHUB_BUILD_RECONCILE_JOB_TYPE;
  private readonly logger = new Logger(ReconcileFinishedGithubBuildsExecutor.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly githubBuilds: GithubBuilds,
  ) {}

  async execute(payload: unknown, context: ExecutionContext): Promise<GithubBuildReconcileResult> {
    const { graceMinutes } = parseGithubBuildReconcilePayload(payload);
    // Global reconcile must not be invoked through a project-scoped schedule.
    const [schedule] = await this.dataSource.query(
      `SELECT id FROM schedules WHERE id = $1 AND "jobType" = $2 AND "projectId" IS NULL`,
      [context.scheduleId, this.type],
    );
    if (!schedule) throw new Error('GitHub build reconcile requires a global schedule');

    // Cheap pre-filter: a recent rerun, correlation or ingest write keeps an execution out.
    const quietBefore = new Date(Date.now() - graceMinutes * 60 * 1000);
    const result: GithubBuildReconcileResult = { scanned: 0, reconciled: 0, skipped: 0, graceMinutes };
    let cursor = 0;
    while (true) {
      const candidates: { id: number }[] = await this.dataSource.query(
        `SELECT e.id FROM test_run_executions e
         JOIN test_runs r ON r.id = e."testRunId"
         WHERE r."executionMode" = 'automated' AND e.status = ANY($1::text[]) AND e."finishedAt" IS NULL
           AND e."githubRunId" IS NOT NULL AND e."updatedAt" < $2 AND e.id > $3
         ORDER BY e.id LIMIT $4`,
        [ACTIVE_STATUSES, quietBefore, cursor, BATCH_SIZE],
      );
      if (!candidates.length) break;
      for (const candidate of candidates) {
        result.scanned++;
        try {
          const applied = await this.githubBuilds.reconcileFinishedGithubRun(candidate.id, graceMinutes);
          if (applied) result.reconciled++;
          else result.skipped++;
        } catch (error) {
          // One bad repo or token must not stop the batch.
          result.skipped++;
          this.logger.warn(`[${context.executionId}] Could not reconcile execution ${candidate.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      cursor = candidates[candidates.length - 1].id;
    }
    this.logger.log(`[${context.executionId}] Reconciled ${result.reconciled} finished GitHub builds; skipped ${result.skipped}`);
    return result;
  }
}
