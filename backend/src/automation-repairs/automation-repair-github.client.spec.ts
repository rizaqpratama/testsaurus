import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutomationRepairGithubClient } from './automation-repair-github.client';
import { validRepairRepository } from './automation-repair-repository';

describe('multi-repository GitHub repair requests', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('uses the selected job repository on the fixed GitHub API host', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ sha: 'abc' }) });
    vi.stubGlobal('fetch', fetchMock);
    await new AutomationRepairGithubClient().request('test-token', 'qa-team/qa-orders', '/git/commits/abc');
    expect(fetchMock).toHaveBeenCalledWith('https://api.github.com/repos/qa-team/qa-orders/git/commits/abc', expect.objectContaining({ redirect: 'error' }));
  });
  it.each(['https://evil.example/repo', 'owner/../repo', 'owner/repo?token=x', 'owner/repo#x', 'owner/..', 'owner/repo.git', '-owner/repo'])('rejects unsafe repository %s without sending credentials', async (repository) => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    expect(validRepairRepository(repository)).toBe(false);
    await expect(new AutomationRepairGithubClient().request('test-token', repository, '')).rejects.toThrow(/Invalid/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not expose an upstream error body that might contain credentials', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ message: 'test-token' }) }));
    await expect(new AutomationRepairGithubClient().request('test-token', 'qa-team/qa-orders', '')).rejects.toThrow(/^GitHub returned HTTP 403/);
  });
});
