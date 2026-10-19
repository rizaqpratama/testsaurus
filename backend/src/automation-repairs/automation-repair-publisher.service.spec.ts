import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { AutomationRepairPublisherService, parseRepairPatch } from './automation-repair-publisher.service';
import { AutomationRepairJob } from './automation-repair-job.entity';

const patch = 'diff --git a/tests/date.py b/tests/date.py\nindex 1234567..7654321 100644\n--- a/tests/date.py\n+++ b/tests/date.py\n@@ -1 +1 @@\n-old\n+new\n';

describe('repair patch publication', () => {
  it('accepts an ordinary automation text patch', () => { expect(parseRepairPatch(patch)[0].path).toBe('tests/date.py'); });
  it.each([
    patch.replaceAll('tests/date.py', 'tests/../.env'),
    patch.replaceAll('tests/date.py', '.github/workflows/deploy.yml'),
    patch.replaceAll('tests/date.py', 'tests/secrets/token.py'),
    patch + '\nGIT binary patch\n',
    patch.replace('+new', '+github_pat_abcdefghijklmnopqrstuv'),
    patch.replace('+new', '+crsr_example_abcdefghijklmnopqrstuv'),
    patch.replace('b/tests/date.py\nindex', 'b/tests/other.py\nindex'),
  ])('rejects unsafe patch input', (value) => { expect(() => parseRepairPatch(value)).toThrow(); });

  let job: AutomationRepairJob;
  let service: AutomationRepairPublisherService;
  let request: ReturnType<typeof vi.fn>;
  let branchExists: boolean;
  let prExists: boolean;
  let failPrResponse: boolean;
  let changedBranch: boolean;
  let original: string;
  let baseMoved: boolean;
  let runEnabled: boolean;
  let credentials: { isConfigured: Mock<() => boolean>; tokenForRepository: Mock<(repository: string) => Promise<string>> };
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    job = { id: 1, projectId: 1, testRunId: 116, status: 'patch_ready', sourceCommit: 'a'.repeat(40), sourceBranch: 'master',
      repositoryOwner: 'ninja-van', repositoryName: 'qa-cs---py', patchDiff: patch, failures: [{ refId: 'TC-1', title: 'Date formatting' }],
      triage: { baselineState: 'defect_present', cause: 'automation_defect', action: 'repair', repeatability: 'unknown', confidence: 'high', reasoning: 'Wrong selector', evidence: ['tests/date.py'], limitations: [] },
      publicationStatus: 'pending', publicationRequestedAt: new Date(), publicationLeaseToken: 'lease', publicationCommit: null } as AutomationRepairJob;
    credentials = { isConfigured: vi.fn().mockReturnValue(true), tokenForRepository: vi.fn().mockResolvedValue('publisher-secret') };
    baseMoved = false;
    runEnabled = true;
    branchExists = false; prExists = false; failPrResponse = false; changedBranch = false; original = 'old\n';
    request = vi.fn(async (_token, repository, path, method, body) => {
      if (path.startsWith('/git/commits/')) return { tree: { sha: 'old-tree' } };
      if (path.startsWith('/git/trees/')) return { truncated: false, tree: [{ path: 'tests/date.py', mode: '100644', type: 'blob', sha: 'old-blob' }] };
      if (path === '/git/blobs/old-blob') return { encoding: 'base64', size: original.length, content: Buffer.from(original).toString('base64') };
      if (path === '/git/blobs') return { sha: 'new-blob' };
      if (path === '/git/trees') return { sha: 'new-tree' };
      if (path === '/git/commits') return { sha: 'new-commit' };
      if (path === `/git/ref/heads/${job.sourceBranch}`) return { object: { sha: baseMoved ? 'b'.repeat(40) : job.sourceCommit } };
      if (path.startsWith('/git/ref/heads/')) return branchExists ? { object: { sha: changedBranch ? 'foreign-commit' : 'new-commit' } } : null;
      if (path === '/git/refs') { branchExists = true; return {}; }
      if (path.startsWith('/pulls?')) return prExists ? [{ html_url: `https://github.com/${repository}/pull/12`, head: { sha: 'new-commit' } }] : [];
      if (path === '/pulls' && method === 'POST') {
        prExists = true;
        if (failPrResponse) throw new Error('Response lost after PR creation');
        return { html_url: `https://github.com/${repository}/pull/12`, head: { sha: 'new-commit' } };
      }
      throw new Error(`Unexpected request ${path}`);
    });
    const jobs = { createQueryBuilder: () => ({ update() { return this; }, set(values: Partial<AutomationRepairJob>) { this.values = values; return this; }, values: {} as Partial<AutomationRepairJob>, where(_sql: string, params: { statuses: string[] }) { this.statuses = params.statuses; return this; }, statuses: [] as string[], async execute() { if (!this.statuses.includes(job.publicationStatus)) return { affected: 0 }; Object.assign(job, this.values); return { affected: 1 }; } }), findOneBy: vi.fn(async () => job), update: vi.fn(async (_where, values) => { Object.assign(job, values); return { affected: 1 }; }) };
    const dataSource = { transaction: vi.fn(async (callback) => callback({ getRepository: () => ({
      createQueryBuilder: () => ({ setLock() { return this; }, setOnLocked() { return this; }, where() { return this; }, andWhere() { return this; }, orderBy() { return this; }, getOne: async () => job }),
      save: async (next) => next,
    }) })) };
    service = new AutomationRepairPublisherService(dataSource as never, jobs as never, { insert: vi.fn() } as never,
      { get: vi.fn(async () => ({ baseBranch: 'master', publishingConfigured: credentials.isConfigured() })) } as never,
      { request } as never, { get: vi.fn().mockReturnValue('http://localhost:3000') } as never,
      { findOneBy: vi.fn(async () => ({ repairAgentEnabled: runEnabled })) } as never, credentials as never);
  });
  it('does not publish old automatically queued work without an explicit request', async () => {
    job.publicationRequestedAt = null;
    await service.publishPending();
    expect(request).not.toHaveBeenCalled();
    expect(job.publicationStatus).toBe('pending');
  });

  it('only an explicit request authorizes publication and repeated requests are idempotent', async () => {
    job.publicationRequestedAt = null; job.publicationStatus = 'off';
    await service.publishPending(); expect(request).not.toHaveBeenCalled();
    await service.queueForRun(116, 1);
    expect(job.publicationRequestedAt).toBeInstanceOf(Date); expect(job.publicationStatus).toBe('pending');
    const requested = job.publicationRequestedAt;
    await service.queueForRun(116, 1); expect(job.publicationRequestedAt).toBe(requested);
    await service.publishPending(); await service.publishPending();
    expect(request.mock.calls.filter((call) => call[2] === '/pulls')).toHaveLength(1);
  });

  it('rejects a diagnosis-only result with no prepared patch', async () => {
    job.status = 'triaged'; job.patchDiff = null;
    await expect(service.queueForRun(116, 1)).rejects.toThrow(/patch-ready/);
    expect(request).not.toHaveBeenCalled();
  });

  it('retains the fix when platform publishing is unavailable and retries with the platform identity', async () => {
    credentials.tokenForRepository.mockRejectedValueOnce(new Error('Draft PR publishing is not configured'));
    await service.publishPending();
    expect(job.publicationStatus).toBe('failed');
    expect(job.publicationError).toMatch(/not configured/);
    expect(job.patchDiff).toBe(patch);
    expect(request).not.toHaveBeenCalled();
    job.publicationStatus = 'pending';
    await service.publishPending();
    expect(job.publicationStatus).toBe('published');
    expect(credentials.tokenForRepository).toHaveBeenCalledWith('ninja-van/qa-cs---py');
  });

  it('rejects a publication retry when platform publishing is not configured', async () => {
    credentials.isConfigured.mockReturnValue(false);
    await expect(service.queueForRun(116, 1)).rejects.toThrow(/platform administrator/);
    expect(request).not.toHaveBeenCalled();
  });

  it('cannot publish without an accepted automation triage', async () => {
    job.triage = null;
    await expect(service.queueForRun(116, 1)).rejects.toThrow(/triage/);
    await service.publishPending();
    expect(job.publicationStatus).toBe('failed');
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects manual publication requests for a run that has not opted in', async () => {
    runEnabled = false;
    await expect(service.queueForRun(116, 1)).rejects.toThrow(/off for this test run/);
    expect(request).not.toHaveBeenCalled();
  });

  it('does not publish when the run has not opted in', async () => {
    runEnabled = false;
    await service.publishPending();
    expect(job.publicationStatus).toBe('failed');
    expect(request).not.toHaveBeenCalled();
  });

  it('creates a draft PR from the pinned commit with validation clearly disclosed', async () => {
    await service.publishPending();
    expect(request).toHaveBeenCalledWith('publisher-secret', 'ninja-van/qa-cs---py', '/git/blobs', 'POST', { content: 'new\n', encoding: 'utf-8' });
    expect(request).toHaveBeenCalledWith('publisher-secret', 'ninja-van/qa-cs---py', '/git/commits', 'POST', expect.objectContaining({ parents: ['a'.repeat(40)] }));
    expect(request).toHaveBeenCalledWith('publisher-secret', 'ninja-van/qa-cs---py', '/pulls', 'POST', expect.objectContaining({ draft: true, base: 'master', body: expect.stringContaining('unvalidated') }));
    expect(job.publicationStatus).toBe('published');
    expect(Logger.prototype.log).toHaveBeenCalledWith('Repair job 1: draft PR publication started');
    expect(Logger.prototype.log).toHaveBeenCalledWith('Repair job 1: draft PR published: https://github.com/ninja-van/qa-cs---py/pull/12; validation not run');
  });
  afterEach(() => vi.restoreAllMocks());

  it('logs publication failure without dumping GitHub responses or credentials', async () => {
    request.mockRejectedValueOnce(new Error('publisher-secret Authorization: Bearer private-token'));
    await service.publishPending();
    expect(job.publicationStatus).toBe('failed');
    expect(Logger.prototype.warn).toHaveBeenCalledWith('Repair job 1: draft PR publication failed; see Repair Lab for details; patch retained');
    expect(JSON.stringify(vi.mocked(Logger.prototype.warn).mock.calls)).not.toMatch(/publisher-secret|private-token/);
    expect(Logger.prototype.log).not.toHaveBeenCalledWith(expect.stringContaining('draft PR published:'));
  });
  it('retains the patch without creating a branch or PR when the base advanced', async () => {
    baseMoved = true;
    await service.publishPending();
    expect(job.publicationStatus).toBe('failed');
    expect(job.publicationError).toMatch(/base branch changed/);
    expect(request.mock.calls.some((call) => call[3] === 'POST')).toBe(false);
  });

  it('publishes to another job repository without using the initial repository', async () => {
    job.repositoryOwner = 'other-team'; job.repositoryName = 'qa-billing'; job.sourceBranch = 'main';
    await service.publishPending();
    expect(job.publicationStatus).toBe('published');
    expect(job.pullRequestUrl).toBe('https://github.com/other-team/qa-billing/pull/12');
    expect(request.mock.calls.every((call) => call[1] === 'other-team/qa-billing')).toBe(true);
    expect(request).toHaveBeenCalledWith('publisher-secret', 'other-team/qa-billing', '/pulls', 'POST', expect.objectContaining({ base: 'main' }));
  });

  it('reuses a created commit, branch and PR after a lost response', async () => {
    failPrResponse = true;
    await service.publishPending();
    expect(job.publicationStatus).toBe('failed');
    failPrResponse = false;
    job.publicationStatus = 'pending';
    await service.publishPending();
    expect(job.publicationStatus).toBe('published');
    expect(request.mock.calls.filter((call) => call[2] === '/git/commits')).toHaveLength(1);
    expect(request.mock.calls.filter((call) => call[2] === '/git/refs')).toHaveLength(1);
    expect(request.mock.calls.filter((call) => call[2] === '/pulls')).toHaveLength(1);
  });
  it('retains the patch and refuses to overwrite an externally changed branch', async () => {
    job.publicationCommit = 'new-commit'; branchExists = true; changedBranch = true;
    await service.publishPending();
    expect(job.publicationStatus).toBe('failed');
    expect(job.publicationError).toMatch(/will not be overwritten/);
    expect(job.patchDiff).toBe(patch);
    expect(request.mock.calls.some((call) => call[3] === 'POST')).toBe(false);
  });
  it('does not publish a patch that fails to apply to the pinned source', async () => {
    original = 'different\n';
    await service.publishPending();
    expect(job.publicationStatus).toBe('failed');
    expect(job.publicationError).toMatch(/does not apply/);
    expect(request.mock.calls.some((call) => call[3] === 'POST')).toBe(false);
  });
});
