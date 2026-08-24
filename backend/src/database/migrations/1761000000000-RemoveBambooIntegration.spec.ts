import { RemoveBambooIntegration1761000000000 } from './1761000000000-RemoveBambooIntegration';

describe('RemoveBambooIntegration1761000000000', () => {
  const queryRunner = () => ({ query: vi.fn().mockResolvedValue(undefined) });

  it('normalizes historical markers before dropping Bamboo storage', async () => {
    const runner = queryRunner();

    await new RemoveBambooIntegration1761000000000().up(runner as any);

    const statements = runner.query.mock.calls.map(([sql]) => String(sql).replace(/\s+/g, ' ').trim());
    expect(statements[0]).toContain(`SET "trigger" = 'legacy'`);
    expect(statements[1]).toContain(`"scopeFilter" - 'integrationProvider'`);
    expect(statements).toContain(`DELETE FROM "schedules" WHERE "jobType" = 'bamboo-sync'`);
    expect(statements.findIndex((sql) => sql.includes('DROP COLUMN IF EXISTS "testSuiteBambooPlanId"')))
      .toBeLessThan(statements.findIndex((sql) => sql.includes('DROP TABLE "test_suite_bamboo_plans"')));
    expect(statements[statements.length - 1]).toContain('DROP COLUMN IF EXISTS "bambooBuildUrl"');
  });

  it('documents the lossy rollback by recreating empty storage structures', async () => {
    const runner = queryRunner();

    await new RemoveBambooIntegration1761000000000().down(runner as any);

    const statements = runner.query.mock.calls.map(([sql]) => String(sql).replace(/\s+/g, ' ').trim());
    expect(statements.some((sql) => sql.includes('CREATE TABLE "test_suite_bamboo_plans"'))).toBe(true);
    expect(statements.some((sql) => sql.includes('CREATE TABLE "test_run_bamboo_builds"'))).toBe(true);
    expect(statements[statements.length - 1]).toContain(`SET "trigger" = 'bamboo'`);
  });
});
