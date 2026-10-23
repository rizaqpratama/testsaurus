import JSZip = require('jszip');
import { ConflictException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { sanitizeReportDetail, TestRunReportsService } from './test-run-reports.service';

const attemptId = 'f6866d14-9f73-4e2d-9a68-8a66b055ae3e';
const sourceDigest = 'a'.repeat(64);
const sourceKey = 'native-allure/sources/sha256/' + sourceDigest + '.zip';

function fixture() {
  const manager = { query: vi.fn() };
  const dataSource = {
    manager,
    query: vi.fn(),
    getRepository: vi.fn(),
    transaction: vi.fn(async (callback: (manager: any) => Promise<unknown>) => callback(manager)),
  };
  const storage = {
    upload: vi.fn().mockResolvedValue(undefined),
    getObjectStream: vi.fn(),
  };
  const service = new TestRunReportsService(dataSource as unknown as DataSource, storage as any);
  return { service, manager, dataSource, storage };
}

describe('TestRunReportsService', () => {
  it('stages a bounded JUnit ZIP with a large result entry without report decompression', async () => {
    const zip = new JSZip();
    zip.file('junit/results.xml', Buffer.alloc(5 * 1024 * 1024, 0x78), { compression: 'STORE' });
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
    const { service, manager, storage } = fixture();
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT state FROM test_run_report_objects')) return [];
      if (sql.includes('INSERT INTO test_run_report_objects')) return [{ state: 'staging' }];
      return [];
    });

    const staged = await service.stageSource(buffer);

    expect(staged.hasAllure).toBe(false);
    expect(staged.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(storage.upload).not.toHaveBeenCalled();
    expect(manager.query).not.toHaveBeenCalled();
  }, 20_000);

  it('retains Allure result ZIPs while keeping report normalization out of request staging', async () => {
    const zip = new JSZip();
    zip.file('allure-results/4f4a-result.json', JSON.stringify({ uuid: '4f4a', name: 'sample', status: 'passed' }));
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    const { service, manager, storage } = fixture();
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT state FROM test_run_report_objects')) return [];
      if (sql.includes('INSERT INTO test_run_report_objects')) return [{ state: 'staging' }];
      return [];
    });

    const staged = await service.stageSource(buffer);

    expect(staged.hasAllure).toBe(true);
    expect(storage.upload).toHaveBeenCalledWith(buffer, staged.key, 'application/zip');
  });

  it('rejects unsafe ZIP paths before object storage is touched', async () => {
    const zip = new JSZip();
    zip.file('../outside.xml', '<testsuite/>');
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    const { service, storage } = fixture();

    await expect(service.stageSource(buffer)).rejects.toThrow('traversal path');
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('binds the immutable execution and item snapshots using the caller transaction', async () => {
    const { service, manager, dataSource } = fixture();
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT e.id, e."testRunId"')) return [{
        id: 322, testRunId: 142, executionIndex: 4, attemptId,
        reportGithubAttempt: 2, githubRunId: '39196888994', workflowName: 'CI', branch: 'main',
        commit: 'abc123', githubWorkflowUrl: 'https://github.test/workflow/1',
        startedAt: '2026-10-23T00:00:00.000Z', finishedAt: '2026-10-23T00:05:00.000Z', runName: 'Nightly',
      }];
      if (sql.includes('SELECT metadata, state FROM test_run_report_objects')) {
        return [{ state: 'owned', metadata: { inventory: [{ path: 'allure/abc-result.json', compressedSize: 10, uncompressedSize: 20 }] } }];
      }
      if (sql.includes('SELECT i.id, i."testCaseId"')) {
        return [{ id: 880, testCaseId: 991, tcRefId: 'CASE-991', title: 'Snapshot title' }];
      }
      if (sql.includes('INSERT INTO test_run_report_sources')) return [{ id: 'source-id' }];
      if (sql.includes('SELECT * FROM test_run_report_states')) return [];
      if (sql.includes('FROM test_run_report_generations')) return [];
      if (sql.includes('INSERT INTO test_run_report_generations')) return [{ id: 'generation-id', status: 'queued' }];
      return [];
    });

    await service.acceptSource(322, attemptId, { key: sourceKey, digest: sourceDigest, hasAllure: true }, manager as unknown as EntityManager);

    expect(dataSource.transaction).not.toHaveBeenCalled();
    const sourceInsert = manager.query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO test_run_report_sources'));
    expect(sourceInsert).toBeDefined();
    expect(JSON.parse(sourceInsert![1][7])).toMatchObject({
      runName: 'Nightly', executionId: 322, build: 4, githubRunId: '39196888994', workflowName: 'CI',
    });
    expect(JSON.parse(sourceInsert![1][8])).toEqual([
      { id: 880, testCaseId: 991, tcRefId: 'CASE-991', title: 'Snapshot title' },
    ]);
  });

  it('starts a new attempt with explicit awaiting_evidence state while preserving previous evidence', async () => {
    const { service, manager, dataSource } = fixture();
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT id, "testRunId", "reportAttemptId"')) return [{ id: 322, testRunId: 142, attemptId }];
      if (sql.includes('SELECT * FROM test_run_report_states')) return [{
        attemptId: 'old-attempt', currentGenerationId: 'old-generation', previousGenerationId: null,
      }];
      return [];
    });

    await service.beginAttempt(322, attemptId, manager as unknown as EntityManager);

    expect(dataSource.transaction).not.toHaveBeenCalled();
    const stateWrite = manager.query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO test_run_report_states'));
    expect(stateWrite?.[0]).toContain('awaiting_evidence');
    expect(stateWrite?.[1]).toEqual([322, attemptId, 'old-generation']);
    expect(manager.query.mock.calls.some(([sql]) => String(sql).includes("status IN ('queued', 'processing')"))).toBe(true);
  });

  it('queues source and attachment object cleanup before deleting run report rows', async () => {
    const { service, manager, dataSource } = fixture();
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('UNION SELECT o."storageKey"')) return [{ storageKey: sourceKey }];
      return [];
    });

    await service.deleteRunReports(142, manager as unknown as EntityManager);

    expect(dataSource.transaction).not.toHaveBeenCalled();
    const cleanup = manager.query.mock.calls.findIndex(([sql]) => String(sql).includes('INSERT INTO test_run_report_cleanup_tasks'));
    const stateDelete = manager.query.mock.calls.findIndex(([sql]) => String(sql).includes('DELETE FROM test_run_report_states'));
    const generationDelete = manager.query.mock.calls.findIndex(([sql]) => String(sql).includes('DELETE FROM test_run_report_generations'));
    const sourceDelete = manager.query.mock.calls.findIndex(([sql]) => String(sql).includes('DELETE FROM test_run_report_sources'));
    expect(cleanup).toBeGreaterThanOrEqual(0);
    expect(cleanup).toBeLessThan(stateDelete);
    expect(stateDelete).toBeLessThan(generationDelete);
    expect(generationDelete).toBeLessThan(sourceDelete);
  });

  it('returns conflict for pending scenario list, detail, and attachment reads', async () => {
    const { service, manager, dataSource, storage } = fixture();
    const generationId = 'pending-generation';
    manager.query.mockResolvedValue([{
      projectId: 9, runId: 142, runName: 'Nightly', executionId: 322, build: 4,
      attemptId, githubAttempt: null, workflowName: null, branch: null, commit: null,
      githubWorkflowUrl: null, startedAt: null, finishedAt: null,
    }]);
    dataSource.query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM test_run_report_states')) {
        return [{ attemptId, current: null, previous: null, pending: generationId }];
      }
      if (sql.includes('FROM test_run_report_generations')) return [{ status: 'queued' }];
      throw new Error('A pending report read must stop before querying published report data.');
    });
    const expectPendingConflict = async (read: Promise<unknown>) => {
      const error = await read.then(() => null, (reason: unknown) => reason);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getStatus()).toBe(409);
      expect((error as Error).message).toBe('Report generation is not ready yet; refresh the overview.');
    };

    await expectPendingConflict(service.getScenarioPage(9, 142, { build: 4, generation: generationId }));
    await expectPendingConflict(service.getScenarioDetail(9, 142, 4, generationId, 'scenario-1'));
    await expectPendingConflict(service.getAttachment(9, 142, 4, generationId, 'attachment-1'));

    expect(manager.query).toHaveBeenCalledTimes(3);
    expect(dataSource.query).toHaveBeenCalledTimes(6);
    expect(storage.getObjectStream).not.toHaveBeenCalled();
  });

  it('uses live execution context while awaiting evidence and omits unsafe workflow URLs', async () => {
    const { service, manager, dataSource } = fixture();
    manager.query.mockResolvedValue([{
      projectId: 9, runId: 142, runName: 'Current run name', executionId: 322, build: 4,
      attemptId, githubAttempt: 3, workflowName: 'Current workflow', branch: 'rerun-branch', commit: 'current-sha',
      githubWorkflowUrl: 'javascript:alert(1)', startedAt: '2026-10-23T02:00:00.000Z', finishedAt: null,
    }]);
    dataSource.query.mockResolvedValue([{
      stateAttemptId: attemptId, attemptId, sourceDigest: null, hasAllure: false,
      executionSnapshot: {}, snapshotDigest: null, pendingStatus: null,
      progressCompleted: null, progressTotal: null, generationDiagnostics: null,
      currentStatus: null, currentDiagnostics: null, previousStatus: 'ready', previousDiagnostics: [],
      sourceId: null, currentGenerationId: null, pendingGenerationId: null,
      previousGenerationId: 'previous-generation', status: 'unavailable', reason: 'awaiting_evidence',
    }]);

    const overview = await service.getOverview(9, 142, 4);

    expect(overview).toMatchObject({
      runName: 'Current run name', branch: 'rerun-branch', commit: 'current-sha',
      workflowName: 'Current workflow', startedAt: '2026-10-23T02:00:00.000Z', finishedAt: null,
      status: 'unavailable', reason: 'awaiting_evidence', previousGeneration: 'previous-generation',
      sourceRevision: null, githubWorkflowUrl: null,
    });
    expect(dataSource.query.mock.calls[0][0]).toContain('src."attemptId" = $2::uuid');
    expect(dataSource.query.mock.calls[0][1]).toEqual([322, attemptId]);
  });

  it('sanitizes details nested in prior attempts without following nested attempt payloads', () => {
    const attempt: any = {
      id: 'retry-1', name: 'Retry', fullName: null, uuid: null, historyId: null, bundle: 'suite',
      status: 'failed', durationMs: 1, start: 1, stop: 2, suite: [], tags: [],
      parameters: [
        { name: 'token', value: 'retry-secret', mode: 'masked' },
        { name: 'hidden', value: 'hidden-secret', hidden: true },
      ],
      mapping: 'unmatched', testCaseId: null, tcRefId: null, attemptCount: 1, flaky: false, muted: false,
      message: 'm'.repeat(21_000), trace: 't'.repeat(61_000),
      steps: [{
        id: 'step-1', name: 'Step', status: 'failed', start: 1, stop: 2, durationMs: 1,
        parameters: [{ name: 'password', value: 'step-secret', mode: 'masked' }], attachments: [],
        steps: [{
          id: 'nested-step', name: 'Nested', status: 'failed', start: 1, stop: 2, durationMs: 1,
          parameters: [{ name: 'private', value: 'nested-secret', hidden: true }], attachments: [], steps: [],
        }],
      }],
      fixtures: [{
        id: 'fixture-1', name: 'Setup', before: [{
          id: 'before-step', name: 'Before', status: 'passed', start: 1, stop: 2, durationMs: 1,
          parameters: [{ name: 'cookie', value: 'fixture-secret', mode: 'masked' }], attachments: [], steps: [],
        }], after: [],
      }],
      attachments: [{ id: 'attempt-attachment', name: 'log', mimeType: 'text/plain', size: 1, available: true }],
    };
    attempt.attempts = [attempt];
    const rawDetail: any = {
      ...attempt,
      id: 'stable-scenario', name: 'Scenario', attempts: [attempt],
      description: null, labels: [], links: [], message: null, trace: null,
      steps: [], fixtures: [], attachments: [], diagnostics: [],
    };

    const safe = sanitizeReportDetail(rawDetail);
    const safeAttempt = safe.attempts[0];
    const serialized = JSON.stringify(safe);

    expect(safeAttempt.message).toHaveLength(20_000);
    expect(safeAttempt.trace).toHaveLength(60_000);
    expect((safeAttempt as any).attempts).toBeUndefined();
    expect(safeAttempt.parameters).toEqual([{ name: 'token', value: '••••', mode: 'masked' }]);
    expect(safeAttempt.steps[0].parameters).toEqual([{ name: 'password', value: '••••', mode: 'masked' }]);
    expect(safeAttempt.steps[0].steps[0].parameters).toEqual([]);
    expect(safeAttempt.fixtures?.[0].before[0].parameters).toEqual([{ name: 'cookie', value: '••••', mode: 'masked' }]);
    for (const secret of ['retry-secret', 'hidden-secret', 'step-secret', 'nested-secret', 'fixture-secret']) {
      expect(serialized).not.toContain(secret);
    }
  });

  it('searches scenario references through the paginated query', async () => {
    const { service, manager, dataSource } = fixture();
    const generationId = 'ready-generation';
    manager.query.mockResolvedValue([{
      projectId: 9, runId: 142, runName: 'Nightly', executionId: 322, build: 4,
      attemptId, githubAttempt: null, workflowName: null, branch: null, commit: null,
      githubWorkflowUrl: null, startedAt: null, finishedAt: null,
    }]);
    dataSource.query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM test_run_report_states')) {
        return [{ attemptId, current: generationId, previous: null, pending: null }];
      }
      if (sql.includes('FROM test_run_report_generations')) return [{ status: 'ready' }];
      throw new Error('Unexpected SQL in scenario reference search test.');
    });

    const queryBuilder = {
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      addOrderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getCount: vi.fn().mockResolvedValue(1),
      getMany: vi.fn().mockResolvedValue([]),
    };
    const repository = {
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
      count: vi.fn().mockResolvedValue(1),
    };
    dataSource.getRepository.mockReturnValue(repository);

    await service.getScenarioPage(9, 142, { build: 4, generation: generationId, q: 'TC-1574' });

    const searchClause = queryBuilder.andWhere.mock.calls.find(([sql]) => String(sql).includes('scenario."tcRefId" ILIKE'));
    expect(searchClause?.[0]).toContain('scenario."tcRefId" ILIKE :query');
    expect(searchClause?.[1]).toEqual({ query: '%TC-1574%' });
  });
});
