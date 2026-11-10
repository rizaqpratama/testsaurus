import { MigrationInterface, QueryRunner } from 'typeorm';

/** Reconcile the historical singular table with the entity's plural table, atomically. */
export class RepairCucumberMigrationSkips1793600000000 implements MigrationInterface {
  name = 'RepairCucumberMigrationSkips1793600000000';

  async up(runner: QueryRunner): Promise<void> {
    if (!runner.isTransactionActive) throw new Error('Cucumber skip repair requires a transaction; run migrations with transaction mode all or each.');
    const legacy = 'cucumber_migration_skip';
    const canonical = 'cucumber_migration_skips';
    const archive = 'cucumber_migration_skip_legacy_1793600000000';
    const hasLegacy = await runner.hasTable(legacy);
    const hasCanonical = await runner.hasTable(canonical);
    if (hasLegacy && hasCanonical && await runner.hasTable(archive)) {
      throw new Error('Cucumber skip repair archive already exists; reconcile it before retrying. No skip rows were changed.');
    }
    for (const table of [hasLegacy ? legacy : null, hasCanonical ? canonical : null].filter(Boolean)) {
      await runner.query(`LOCK TABLE "${table}" IN ACCESS EXCLUSIVE MODE`);
      const duplicates = await runner.query(`SELECT 1 FROM "${table}" GROUP BY "projectId", "cucumberProjectId", "entityType", "entityId" HAVING COUNT(*) > 1 LIMIT 1`);
      if (duplicates.length) throw new Error(`Cucumber skip repair found duplicate logical keys in ${table}; reconcile them before retrying. No skip rows were changed.`);
      const orphans = await runner.query(`SELECT 1 FROM "${table}" s WHERE NOT EXISTS (SELECT 1 FROM projects p WHERE p.id = s."projectId") OR (s."actorId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s."actorId")) LIMIT 1`);
      if (orphans.length) throw new Error(`Cucumber skip repair found orphan project/actor references in ${table}; reconcile them before retrying. No skip rows were changed.`);
    }
    if (hasLegacy && !hasCanonical) {
      await runner.query(`ALTER TABLE "${legacy}" RENAME TO "${canonical}"`);
    } else if (!hasCanonical) {
      await runner.query(`CREATE TABLE "${canonical}" (
        id serial PRIMARY KEY, "projectId" integer NOT NULL, "cucumberProjectId" varchar(255) NOT NULL,
        "entityType" varchar(32) NOT NULL, "entityId" varchar(255) NOT NULL, reason text,
        "actorId" integer, "actorSub" varchar(512), "createdAt" timestamp NOT NULL DEFAULT now()
      )`);
    }
    if (hasLegacy && hasCanonical) {
      const conflicts = await runner.query(`SELECT 1 FROM "${legacy}" s JOIN "${canonical}" c USING ("projectId", "cucumberProjectId", "entityType", "entityId")
        WHERE s.reason IS DISTINCT FROM c.reason OR s."actorId" IS DISTINCT FROM c."actorId" OR s."actorSub" IS DISTINCT FROM c."actorSub" LIMIT 1`);
      if (conflicts.length) throw new Error('Cucumber skip repair found conflicting logical keys across both tables; reconcile their reason/actor values before retrying. No skip rows were changed.');
      const columns = '"projectId", "cucumberProjectId", "entityType", "entityId", reason, "actorId", "actorSub", "createdAt"';
      const missing = `NOT EXISTS (SELECT 1 FROM "${canonical}" c WHERE c."projectId"=s."projectId" AND c."cucumberProjectId"=s."cucumberProjectId" AND c."entityType"=s."entityType" AND c."entityId"=s."entityId")`;
      await runner.query(`INSERT INTO "${canonical}" (id, ${columns}) SELECT id, ${columns} FROM "${legacy}" s WHERE ${missing} AND NOT EXISTS (SELECT 1 FROM "${canonical}" c WHERE c.id=s.id)`);
      await this.resetSequence(runner, canonical, legacy);
      await runner.query(`INSERT INTO "${canonical}" (${columns}) SELECT ${columns} FROM "${legacy}" s WHERE ${missing}`);
      // Preserve the complete source, including original IDs, timestamps and extra columns.
      // Removing the writable old name also prevents stale application instances writing it.
      await runner.query(`ALTER TABLE "${legacy}" RENAME TO "${archive}"`);
    }
    await runner.query(`ALTER TABLE "${canonical}" ALTER COLUMN "cucumberProjectId" TYPE varchar(255), ALTER COLUMN "entityType" TYPE varchar(32), ALTER COLUMN "entityId" TYPE varchar(255), ALTER COLUMN "actorSub" TYPE varchar(512)`);
    const table = (await runner.getTable(canonical))!;
    const key = ['projectId', 'cucumberProjectId', 'entityType', 'entityId'];
    if (!table.uniques.some((unique) => unique.columnNames.length === key.length && key.every((column) => unique.columnNames.includes(column)))) {
      await runner.query(`ALTER TABLE "${canonical}" ADD CONSTRAINT "UQ_cucumber_migration_skips_scope_entity" UNIQUE ("projectId", "cucumberProjectId", "entityType", "entityId")`);
    }
    for (const fk of table.foreignKeys.filter((fk) => fk.columnNames.some((column) => ['projectId', 'actorId'].includes(column)))) {
      await runner.dropForeignKey(canonical, fk);
    }
    await runner.query(`ALTER TABLE "${canonical}" ADD CONSTRAINT "FK_cucumber_migration_skips_project" FOREIGN KEY ("projectId") REFERENCES projects(id) ON DELETE CASCADE`);
    await runner.query(`ALTER TABLE "${canonical}" ADD CONSTRAINT "FK_cucumber_migration_skips_actor" FOREIGN KEY ("actorId") REFERENCES users(id) ON DELETE SET NULL`);
    await this.resetSequence(runner, canonical);
  }

  private async resetSequence(runner: QueryRunner, table: string, source?: string): Promise<void> {
    const [{ sequence }] = await runner.query('SELECT pg_get_serial_sequence($1, $2) AS sequence', [table, 'id']);
    let ownedSequence: string = sequence;
    if (!ownedSequence) {
      const name = 'cucumber_migration_skips_repair_1793600000000_id_seq';
      await runner.query(`CREATE SEQUENCE "${name}" OWNED BY "${table}".id`);
      await runner.query(`ALTER TABLE "${table}" ALTER COLUMN id SET DEFAULT nextval('${name}'::regclass)`);
      ownedSequence = name;
    }
    await runner.query(`SELECT setval($1::regclass, GREATEST(COALESCE(MAX(id), 0)${source ? `, (SELECT COALESCE(MAX(id), 0) FROM "${source}")` : ''}, 1), EXISTS (SELECT 1 FROM "${table}")) FROM "${table}"`, [ownedSequence]);
  }

  async down(): Promise<void> {
    throw new Error('Cucumber skip reconciliation cannot be reversed automatically without risking merged or post-upgrade data. Restore the pre-upgrade backup or use a reviewed forward repair.');
  }
}
