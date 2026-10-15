import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { AutomationRepairPublisherService } from './automation-repair-publisher.service';
const diff = (path: string, old: string, next: string) =>
  `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-${old}\n+${next}\n`;
function setup() {
  const base = 'a'.repeat(40),
    oldHead = 'b'.repeat(40),
    newHead = 'c'.repeat(40);
  const job: any = {
    id: 10,
    repositoryOwner: 'qa',
    repositoryName: 'repo',
    attemptCount: 2,
    testRunId: 116,
    sourceCommit: base,
    sourceBranch: 'fixture',
    publicationLeaseToken: 'lease',
    publicationCommit: oldHead,
    pullRequestUrl: 'https://github.com/qa/repo/pull/1',
    patchDiff: diff('src/second.py', 'before', 'after'),
    revision: {
      expectedHead: oldHead,
      previousPatch: diff('src/first.py', 'original', 'previous'),
    },
  };
  const pr: any = {
    html_url: job.pullRequestUrl,
    state: 'open',
    merged_at: null,
    head: {
      sha: oldHead,
      ref: 'testsaurus/repair-10',
      repo: { full_name: 'qa/repo' },
    },
    base: { ref: 'fixture' },
  };
  let head = oldHead;
  let baseHead = base;
  const marker = `Testsaurus repair #10 attempt 2: ${createHash('sha256').update(job.patchDiff).digest('hex')}`;
  const request = vi.fn(async (path: string) => {
    if (path.startsWith('/pulls?')) return [pr];
    if (path === '/git/ref/heads/fixture') return { object: { sha: baseHead } };
    if (path === '/git/ref/heads/testsaurus/repair-10')
      return { object: { sha: head } };
    if (path === `/git/commits/${base}`)
      return { tree: { sha: 'original-tree' } };
    if (path === `/git/commits/${newHead}`)
      return {
        message: marker,
        tree: { sha: 'desired-tree' },
        parents: [{ sha: oldHead }],
      };
    if (path.startsWith('/git/trees/original-tree'))
      return {
        truncated: false,
        tree: [
          { path: 'src/first.py', mode: '100644', type: 'blob', sha: 'first' },
          {
            path: 'src/second.py',
            mode: '100644',
            type: 'blob',
            sha: 'second',
          },
        ],
      };
    if (path.startsWith('/git/blobs/'))
      return {
        encoding: 'base64',
        size: 9,
        content: Buffer.from(
          path.endsWith('first') ? 'original\n' : 'before\n',
        ).toString('base64'),
      };
    if (path === '/git/blobs') return { sha: 'blob' };
    if (path === '/git/trees') return { sha: 'desired-tree' };
    throw Error(`Unexpected request ${path}`);
  });
  const appendCommit = vi.fn(async () => {
    head = newHead;
    return { oid: newHead, tree: { oid: 'desired-tree' } };
  });
  const jobs = { update: vi.fn(async () => ({ affected: 1 })) };
  const service = new AutomationRepairPublisherService(
    { getRepository: () => ({ update: vi.fn() }) } as never,
    jobs as never,
    { insert: vi.fn() } as never,
    {} as never,
    { appendCommit } as never,
    {} as never,
    { findOneBy: async () => ({ repairAgentEnabled: true }) } as never,
    {} as never,
  );
  const publish = () =>
    (service as any).publishRevision(
      job,
      'token',
      'qa/repo',
      'fixture',
      'testsaurus/repair-10',
      request,
    );
  return {
    job,
    pr,
    request,
    appendCommit,
    publish,
    jobs,
    setBase: (v: string) => {
      baseHead = v;
    },
    setHead: (v: string) => {
      head = v;
    },
    newHead,
    oldHead,
  };
}
describe('same-PR revision publication', () => {
  it('appends with the reviewed head and restores files removed from the cumulative proposal', async () => {
    const f = setup();
    await f.publish();
    const files = f.appendCommit.mock.calls[0] as unknown as any[];
    expect(files[3]).toBe(f.oldHead);
    const additions = files[5].additions;
    expect(
      Buffer.from(
        additions.find((a: any) => a.path === 'src/first.py').contents,
        'base64',
      ).toString(),
    ).toBe('original\n');
    expect(
      Buffer.from(
        additions.find((a: any) => a.path === 'src/second.py').contents,
        'base64',
      ).toString(),
    ).toBe('after\n');
    expect(f.job.publicationCommit).toBe(f.newHead);
  });
  it('can restore an assertion touched by a historical proposal without weakening the new cumulative patch', async () => {
    const f = setup();
    f.job.revision.previousPatch = diff(
      'src/first.py',
      'assert expected',
      'assert changed',
    );
    await f.publish();
    expect(f.appendCommit).toHaveBeenCalledTimes(1);
  });
  it.each(['closed', 'merged'])('stops for a %s PR', async (state) => {
    const f = setup();
    if (state === 'closed') f.pr.state = state;
    else f.pr.merged_at = 'today';
    await expect(f.publish()).rejects.toThrow(/closed, merged/);
    expect(f.appendCommit).not.toHaveBeenCalled();
  });
  it('stops if the base moves while assembling the revision', async () => {
    const f = setup();
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async (path) => {
      const result = await original(path);
      if (path === '/git/trees') f.setBase('d'.repeat(40));
      return result;
    });
    await expect(f.publish()).rejects.toThrow(/base branch changed/);
    expect(f.appendCommit).not.toHaveBeenCalled();
  });
  it('rejects a PR whose head is in another repository', async () => {
    const f = setup();
    f.pr.head.repo = { full_name: 'qa/other' };
    await expect(f.publish()).rejects.toThrow(/branches changed/);
    expect(f.appendCommit).not.toHaveBeenCalled();
  });
  it('does not overwrite an external branch edit', async () => {
    const f = setup();
    f.setHead('d'.repeat(40));
    await expect(f.publish()).rejects.toThrow();
    expect(f.appendCommit).not.toHaveBeenCalled();
  });
  it('reconciles a successful mutation whose response was lost without adding another commit', async () => {
    const f = setup();
    f.appendCommit.mockImplementationOnce(async () => {
      f.setHead(f.newHead);
      throw Error('timeout');
    });
    await f.publish();
    expect(f.appendCommit).toHaveBeenCalledTimes(1);
    expect(f.job.publicationCommit).toBe(f.newHead);
    await f.publish();
    expect(f.appendCommit).toHaveBeenCalledTimes(1);
  });
});
