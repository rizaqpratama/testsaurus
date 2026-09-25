import { MigrationInterface, QueryRunner } from 'typeorm';
import { buildRowTcRefId, normalizeSourceRefId } from '../../test-runs/test-run-reference';

type SnapshotRow = { id: number; refId: string | null };
type ItemRow = {
  id: number;
  testRunExecutionId: number;
  parentOutlineId: number | null;
  outlineIdx: number | null;
  snapshotSteps: unknown;
  snapshotRefId: string | null;
};

export class AddTestRunTcRefIdentity1761200000001 implements MigrationInterface {
  name = 'AddTestRunTcRefIdentity1761200000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_snapshots" ADD COLUMN "snapshotRefId" character varying`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN "tcRefId" character varying`);

    const snapshots: SnapshotRow[] = await queryRunner.query(`
      SELECT snapshot."id", test_case."refId"
      FROM "test_run_snapshots" snapshot
      LEFT JOIN "test_cases" test_case ON test_case."id" = snapshot."testCaseId"
    `);
    for (const snapshot of snapshots) {
      let normalized: string | null;
      try {
        normalized = normalizeSourceRefId(snapshot.refId);
      } catch (error: any) {
        throw new Error(`Cannot migrate test-run snapshot #${snapshot.id}: ${error?.message ?? error}`);
      }
      await queryRunner.query(
        `UPDATE "test_run_snapshots" SET "snapshotRefId" = $1 WHERE "id" = $2`,
        [normalized, snapshot.id],
      );
    }

    const items: ItemRow[] = await queryRunner.query(`
      SELECT item."id", item."testRunExecutionId", item."parentOutlineId", item."outlineIdx",
             item."snapshotSteps", snapshot."snapshotRefId"
      FROM "test_run_items" item
      LEFT JOIN "test_run_snapshots" snapshot ON snapshot."id" = item."testRunSnapshotId"
      ORDER BY item."id"
    `);
    for (const item of items) {
      const rawContent = typeof (item.snapshotSteps as any)?.rawContent === 'string'
        ? (item.snapshotSteps as any).rawContent
        : '';
      const isOutlineParent = item.parentOutlineId == null && /^\s*Scenario Outline\s*:/im.test(rawContent);
      const tcRefId = item.parentOutlineId != null
        ? buildRowTcRefId(item.snapshotRefId, item.outlineIdx!)
        : isOutlineParent
          ? null
          : item.snapshotRefId;
      await queryRunner.query(`UPDATE "test_run_items" SET "tcRefId" = $1 WHERE "id" = $2`, [tcRefId, item.id]);
    }

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_test_run_items_execution_tc_ref"
      ON "test_run_items" ("testRunExecutionId", "tcRefId")
      WHERE "tcRefId" IS NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_test_run_items_execution_tc_ref"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN "tcRefId"`);
    await queryRunner.query(`ALTER TABLE "test_run_snapshots" DROP COLUMN "snapshotRefId"`);
  }
}
