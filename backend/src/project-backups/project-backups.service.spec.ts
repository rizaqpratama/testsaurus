import JSZip = require('jszip');
import { ProjectBackupsService } from './project-backups.service';
import { TestRun } from '../test-runs/test-run.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';

function harness(repairAgentEnabled = true, executionMode = 'automated', workflowAvailable = true) {
  const service = Object.create(ProjectBackupsService.prototype) as any;
  const emptyRepo = {
    find: vi.fn().mockResolvedValue([]), findOne: vi.fn().mockResolvedValue(null),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const workflow = { id: 7, name: 'Regression', workflowFile: 'regression.yml', githubRepoName: 'tests' };
  const run = { id: 10, name: 'Regression run', executionMode, repairAgentEnabled,
    status: 'failed', currentExecutionId: 20, items: [], configuredTestCases: [],
    executions: [{ id: 20, trigger: 'manual', branch: 'main' }],
    automationConfig: executionMode === 'automated' ? { version: 1, branch: 'main', workflow } : null };
  const insertedRuns: Array<Record<string, any>> = [];
  let nextId = 100;
  const manager = {
    getRepository: (entity: unknown) => entity === TestSuite
      ? { ...emptyRepo, findOne: vi.fn().mockResolvedValue({ id: 3 }) }
      : entity === TestSuiteWorkflow
        ? { ...emptyRepo, findOne: vi.fn().mockResolvedValue(workflowAvailable ? workflow : null) }
        : emptyRepo,
    query: vi.fn().mockResolvedValue([]),
    insert: vi.fn(async (entity, value) => {
      if (entity === TestRun) insertedRuns.push(value);
      return { identifiers: [{ id: nextId++ }] };
    }),
    update: vi.fn(), delete: vi.fn(),
    create: vi.fn((_entity, value) => value),
    save: vi.fn(async (_entity, value) => ({ id: nextId++, ...value })),
  };
  Object.assign(service, {
    logger: { log: vi.fn(), warn: vi.fn() },
    projectRepo: { findOne: vi.fn().mockResolvedValue({ id: 1, name: 'Project', slug: 'project' }) },
    folderRepo: emptyRepo, tagRepo: emptyRepo, profileRepo: emptyRepo, testCaseRepo: emptyRepo,
    testRunRepo: { find: vi.fn().mockResolvedValue([run]) }, knowledgeDocRepo: emptyRepo,
    sessionRepo: emptyRepo, feedbackRepo: emptyRepo, memberRepo: emptyRepo,
    userRepo: emptyRepo, roleRepo: emptyRepo,
    auditLogRepo: { createQueryBuilder: () => ({
      leftJoinAndSelect() { return this; }, where() { return this; },
      orderBy() { return this; }, getMany: async () => [],
    }) },
    dataSource: { getRepository: () => emptyRepo,
      transaction: vi.fn(async (callback) => callback(manager)) },
    storage: { upload: vi.fn(), delete: vi.fn() },
    knowledgeService: { restoreContent: vi.fn() },
    embeddingService: { reembedProject: vi.fn() },
    widgetRegistry: { starterWidgets: () => [] },
  });
  return { service, insertedRuns };
}

describe('repair opt-in backup compatibility', () => {
  it.each([true, false])('preserves automated repair opt-in through a ZIP round trip (%s)', async (enabled) => {
    const { service, insertedRuns } = harness(enabled);
    const { buffer } = await service.buildZip(1);
    const zip = await JSZip.loadAsync(buffer);
    const savedRuns = JSON.parse(await zip.file('data/test-runs.json')!.async('string'));
    expect(savedRuns[0]).toMatchObject({ executionMode: 'automated', repairAgentEnabled: enabled });

    await service.restore(1, buffer);

    expect(insertedRuns).toEqual([expect.objectContaining({ executionMode: 'automated', repairAgentEnabled: enabled })]);
  });

  it('restores older schema-version-1 backups without opting runs into repairs', async () => {
    const { service, insertedRuns } = harness();
    const { buffer } = await service.buildZip(1);
    const zip = await JSZip.loadAsync(buffer);
    const runs = JSON.parse(await zip.file('data/test-runs.json')!.async('string'));
    delete runs[0].repairAgentEnabled;
    zip.file('data/test-runs.json', JSON.stringify(runs));

    await service.restore(1, await zip.generateAsync({ type: 'nodebuffer' }));

    expect(insertedRuns[0]).toMatchObject({ executionMode: 'automated', repairAgentEnabled: false });
  });

  it('keeps repairs disabled when an unmatched workflow makes the restored run manual', async () => {
    const { service, insertedRuns } = harness(true, 'automated', false);
    const { buffer } = await service.buildZip(1);

    const result = await service.restore(1, buffer);

    expect(insertedRuns[0]).toMatchObject({ executionMode: 'manual', repairAgentEnabled: false });
    expect(result.warnings).toEqual(expect.arrayContaining([expect.stringContaining('as manual')]));
  });

  it('does not opt manual runs into repairs even when a backup contains an enabled flag', async () => {
    const { service, insertedRuns } = harness(true, 'manual');
    const { buffer } = await service.buildZip(1);
    const zip = await JSZip.loadAsync(buffer);
    const runs = JSON.parse(await zip.file('data/test-runs.json')!.async('string'));
    expect(runs[0].repairAgentEnabled).toBe(false);
    runs[0].repairAgentEnabled = true;
    zip.file('data/test-runs.json', JSON.stringify(runs));

    await service.restore(1, await zip.generateAsync({ type: 'nodebuffer' }));

    expect(insertedRuns[0]).toMatchObject({ executionMode: 'manual', repairAgentEnabled: false });
  });
});
