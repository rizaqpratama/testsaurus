import { MigrationInterface, QueryRunner } from 'typeorm';
/** Preserve distinct saved cases/provenance when legacy reports become one view. */
export class RetainHistoricalBuildCoverage1791910000000 implements MigrationInterface {
  name = 'RetainHistoricalBuildCoverage1791910000000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`UPDATE automation_repair_jobs canonical SET failures = COALESCE((
      SELECT jsonb_agg(saved.snapshot ORDER BY saved.item_id) FROM (
        SELECT DISTINCT ON (failure->>'itemId') failure || jsonb_build_object('legacyJobId', historical.id) AS snapshot,
          failure->>'itemId' AS item_id
        FROM automation_repair_jobs historical
        CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(historical.failures) = 'array' THEN historical.failures ELSE '[]'::jsonb END) failure
        WHERE (historical.id = canonical.id OR historical."archivedToJobId" = canonical.id) AND failure ? 'itemId'
        ORDER BY failure->>'itemId', CASE WHEN historical.id = canonical.id THEN 0 ELSE 1 END, historical.id
      ) saved), '[]'::jsonb)
      WHERE canonical."protocolVersion" = 1 AND canonical."archivedToJobId" IS NULL`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`UPDATE automation_repair_jobs job SET failures = COALESCE((
      SELECT jsonb_agg(failure - 'legacyJobId') FROM jsonb_array_elements(job.failures) failure
      WHERE NOT failure ? 'legacyJobId' OR failure->>'legacyJobId' = job.id::text), '[]'::jsonb)
      WHERE job."protocolVersion" = 1 AND job."archivedToJobId" IS NULL`);
  }
}
