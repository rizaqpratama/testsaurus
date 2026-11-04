import type { ExecutionStatus } from '@testsaurus/shared';
import { MigrationInterface, QueryRunner } from 'typeorm';
import {
  expandScenarioOutline,
  extractRawContent,
  ScenarioOutlineExpansionError,
} from '../../test-management/public/gherkin';

type LegacyItem = {
  id: number;
  testRunId: number;
  testRunExecutionId: number;
  testCaseId: number;
  testRunSnapshotId: number | null;
  snapshotTitle: string | null;
  snapshotSteps: unknown;
  snapshotTags: unknown;
  snapshotFolderId: number | null;
  executionStatus: ExecutionStatus;
  assignedTo: string | null;
  notes: string | null;
  stepStatuses: unknown;
  outlineExecutionStatuses: Array<{ row: number; status: ExecutionStatus; name?: string }> | null;
  jiraTicketId: string | null;
  jiraCommentId: string | null;
  jiraPostedAt: Date | null;
  duration: number | null;
  errorLog: string | null;
  errorStack: string | null;
  retryCount: number;
  attachments: unknown;
};

function parseStepStatuses(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object');
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((entry) => !!entry && typeof entry === 'object') : [];
  } catch {
    return [];
  }
}

function deriveParentStatus(statuses: ExecutionStatus[]): ExecutionStatus {
  if (!statuses.length || statuses.every((status) => status === 'not_executed')) return 'not_executed';
  if (statuses.some((status) => status === 'in_progress' || status === 'not_executed')) return 'in_progress';
  return new Set(statuses).size === 1 ? statuses[0] : 'completed';
}

export class FlattenScenarioOutlineItems1761200000000 implements MigrationInterface {
  name = 'FlattenScenarioOutlineItems1761200000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN "parentOutlineId" integer`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN "outlineIdx" integer`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD CONSTRAINT "UQ_test_run_items_identity" UNIQUE ("id", "testRunId", "testRunExecutionId")`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD CONSTRAINT "CHK_test_run_items_outline_pair" CHECK (("parentOutlineId" IS NULL AND "outlineIdx" IS NULL) OR ("parentOutlineId" IS NOT NULL AND "outlineIdx" IS NOT NULL))`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD CONSTRAINT "CHK_test_run_items_outline_idx" CHECK ("outlineIdx" IS NULL OR "outlineIdx" >= 0)`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD CONSTRAINT "CHK_test_run_items_not_self_parent" CHECK ("parentOutlineId" IS NULL OR "parentOutlineId" <> "id")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_test_run_items_outline_child" ON "test_run_items" ("testRunExecutionId", "parentOutlineId", "outlineIdx") WHERE "parentOutlineId" IS NOT NULL`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD CONSTRAINT "FK_test_run_items_outline_parent" FOREIGN KEY ("parentOutlineId", "testRunId", "testRunExecutionId") REFERENCES "test_run_items" ("id", "testRunId", "testRunExecutionId") ON DELETE CASCADE`);

    const items: LegacyItem[] = await queryRunner.query(`SELECT * FROM "test_run_items" ORDER BY "id" ASC`);
    for (const item of items) {
      let expanded;
      try {
        expanded = expandScenarioOutline(extractRawContent(item.snapshotSteps), {
          legacyPlaceholderAliases: true,
        });
      } catch (error) {
        // Historical snapshots can contain malformed outlines that predate the
        // strict parser (for example, a placeholder with no matching Examples
        // column). Preserve those items as-is instead of blocking application
        // startup or inventing row data that was never supplied.
        if (error instanceof ScenarioOutlineExpansionError) continue;
        throw error;
      }
      if (!expanded) continue;
      const legacySteps = parseStepStatuses(item.stepStatuses);
      const childStatuses: ExecutionStatus[] = [];
      for (const row of expanded.rows) {
        const explicitStatus = item.outlineExecutionStatuses?.find((entry) => entry.row === row.outlineIdx)?.status;
        const rowSteps = legacySteps
          .filter((entry) => entry.outlineRow === row.outlineIdx)
          .map(({ outlineRow: _outlineRow, ...entry }) => entry);
        const rowStepStatus = rowSteps.find((entry) => entry.status && entry.status !== 'not_executed')?.status as ExecutionStatus | undefined;
        const childStatus = explicitStatus ?? rowStepStatus ?? item.executionStatus;
        childStatuses.push(childStatus);
        await queryRunner.query(
          `INSERT INTO "test_run_items" (
            "testRunId", "testRunExecutionId", "testCaseId", "testRunSnapshotId",
            "parentOutlineId", "outlineIdx", "snapshotTitle", "snapshotSteps", "snapshotStepsList",
            "snapshotTags", "snapshotFolderId", "executionStatus", "assignedTo", "notes", "stepStatuses",
            "jiraTicketId", "jiraCommentId", "jiraPostedAt", "duration", "errorLog", "errorStack",
            "retryCount", "attachments", "createdAt", "updatedAt"
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13,$14,$15,
            $16,$17,$18,$19,$20,$21,$22,$23::jsonb,NOW(),NOW()
          )`,
          [
            item.testRunId, item.testRunExecutionId, item.testCaseId, item.testRunSnapshotId,
            item.id, row.outlineIdx, row.title, JSON.stringify({ rawContent: row.rawContent }),
            JSON.stringify(row.steps), JSON.stringify(item.snapshotTags), item.snapshotFolderId,
            childStatus, item.assignedTo, item.notes,
            rowSteps.length ? JSON.stringify(rowSteps) : null,
            item.jiraTicketId, item.jiraCommentId, item.jiraPostedAt, item.duration,
            item.errorLog, item.errorStack, item.retryCount, JSON.stringify(item.attachments),
          ],
        );
      }
      await queryRunner.query(
        `UPDATE "test_run_items" SET "executionStatus" = $1 WHERE "id" = $2`,
        [deriveParentStatus(childStatuses), item.id],
      );
    }
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN "outlineExecutionStatuses"`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN "outlineExecutionStatuses" jsonb`);
    await queryRunner.query(`
      UPDATE "test_run_items" parent
      SET "outlineExecutionStatuses" = rows.statuses
      FROM (
        SELECT "parentOutlineId", jsonb_agg(
          jsonb_build_object('row', "outlineIdx", 'status', "executionStatus", 'name', "snapshotTitle")
          ORDER BY "outlineIdx"
        ) AS statuses
        FROM "test_run_items"
        WHERE "parentOutlineId" IS NOT NULL
        GROUP BY "parentOutlineId"
      ) rows
      WHERE parent."id" = rows."parentOutlineId"
    `);
    await queryRunner.query(`DELETE FROM "test_run_items" WHERE "parentOutlineId" IS NOT NULL`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP CONSTRAINT "FK_test_run_items_outline_parent"`);
    await queryRunner.query(`DROP INDEX "UQ_test_run_items_outline_child"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP CONSTRAINT "CHK_test_run_items_not_self_parent"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP CONSTRAINT "CHK_test_run_items_outline_idx"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP CONSTRAINT "CHK_test_run_items_outline_pair"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP CONSTRAINT "UQ_test_run_items_identity"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN "outlineIdx"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN "parentOutlineId"`);
  }
}
