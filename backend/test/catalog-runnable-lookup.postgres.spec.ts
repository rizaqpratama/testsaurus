import { createRequire } from 'node:module';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

const url = process.env.MIGRATION_CATALOG_DATABASE_URL;
describe.skipIf(!url)('Runnable catalog lookup (PostgreSQL)', () => {
  let source: DataSource;
  let lookup: any;
  let projectId: number;
  let otherProjectId: number;
  let caseId: number;
  let embeddedId: number;
  let refId: string;
  const load = (name: string) => createRequire(path.resolve('package.json'))(path.resolve('dist/src', name));
  beforeAll(async () => {
    const config = load('platform/database/database.config');
    source = new DataSource({ type: 'postgres', url, entities: config.DATABASE_ENTITIES,
      migrations: config.DATABASE_MIGRATIONS, migrationsRun: true });
    await source.initialize();
    lookup = new (load('test-management/features/find-runnable-catalog-case/find-runnable-catalog-case.use-case').FindRunnableCatalogCaseUseCase)(source);
    refId = randomUUID();
    [{ id: projectId }] = await source.query('INSERT INTO projects (name,slug) VALUES ($1,$1) RETURNING id', [refId]);
    [{ id: otherProjectId }] = await source.query('INSERT INTO projects (name,slug) VALUES ($1,$1) RETURNING id', [randomUUID()]);
    [{ id: caseId }] = await source.query('INSERT INTO test_cases ("projectId","refId",title,content) VALUES ($1,$2,$3,$4) RETURNING id', [projectId, refId, 'Public case', 'Scenario: Example']);
    [{ id: embeddedId }] = await source.query('INSERT INTO test_cases ("projectId",title,"isEmbedded") VALUES ($1,$2,true) RETURNING id', [projectId, 'Embedded']);
  });
  afterAll(async () => {
    await source?.query('DELETE FROM projects WHERE id IN ($1,$2)', [projectId, otherProjectId]);
    await source?.destroy();
  });
  it('provides the same plain id/ref/title/content projection by id or ref', async () => {
    const expected = { id: caseId, refId, title: 'Public case', content: 'Scenario: Example' };
    expect(await lookup.execute({ projectId, selection: { id: caseId } })).toEqual(expected);
    expect(await lookup.execute({ projectId, selection: { refId } })).toEqual(expected);
  });
  it('enforces project visibility and excludes embedded or missing definitions', async () => {
    expect(await lookup.execute({ projectId: otherProjectId, selection: { id: caseId } })).toBeNull();
    expect(await lookup.execute({ projectId: otherProjectId, selection: { refId } })).toBeNull();
    expect(await lookup.execute({ projectId, selection: { id: embeddedId } })).toBeNull();
    expect(await lookup.execute({ projectId, selection: { id: -1 } })).toBeNull();
  });
});
