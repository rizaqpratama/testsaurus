import { AutomationRepairContextService } from './automation-repair-context.service';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { randomUUID, createHash } from 'node:crypto';
import { applyPatch, parsePatch } from 'diff';
import { TestRun } from '../test-runs/test-run.entity';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { AutomationRepairSettingsService, validRepairBranch } from './automation-repair-settings.service';
import { AutomationRepairGithubClient } from './automation-repair-github.client';
import { validRepairRepository } from './automation-repair-repository';
import { permitsAutomationRepair, repairPatchIntentConcerns, redactRepairText } from '@testsaurus/shared';
import { ConfigService } from '@nestjs/config';

export function parseRepairPatch(patch: string, inspectIntent = true) {
  if (inspectIntent && repairPatchIntentConcerns(patch).length) throw new Error('Changes to assertions or test execution require manual handling');
  if (!patch || Buffer.byteLength(patch) > 280_000) throw new Error('The patch is empty or exceeds the publication limit');
  if (/^(?:GIT binary patch|Binary files |rename |copy |old mode |new mode )/m.test(patch)
    || /^(?:new file mode|deleted file mode) (?!100644$)/m.test(patch)) {
    throw new Error('Only ordinary text-file edits may be published');
  }
  if (/\b(?:github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16})\b/.test(patch)) {
    throw new Error('The patch contains a possible credential and needs human review');
  }
  let parts: ReturnType<typeof parsePatch>;
  try { parts = parsePatch(patch); } catch { throw new Error('The patch is not a valid unified text diff'); }
  if (!parts.length || parts.length > 20) throw new Error('Publish between 1 and 20 changed files per repair');
  const paths = new Set<string>();
  const changes = parts.map((part) => {
    const oldPath = part.oldFileName === '/dev/null' ? null : part.oldFileName?.replace(/^a\//, '');
    const newPath = part.newFileName === '/dev/null' ? null : part.newFileName?.replace(/^b\//, '');
    const path = newPath ?? oldPath;
    if (!path || !/^(src|tests)\/[A-Za-z0-9_./-]+$/.test(path) || path.length > 250
      || path.split('/').some((p) => p === '.' || p === '..' || p.startsWith('.env') || /^(secrets|credentials|\.secrets)$/.test(p))
      || /\.(pem|key|p12|pfx)$/i.test(path) || (oldPath && newPath && oldPath !== newPath)
      || paths.has(path) || !part.hunks.length) throw new Error('The patch contains an unsupported or disallowed file path');
    paths.add(path);
    return { path, oldPath, newPath, patch: part };
  });
  const headers = [...patch.matchAll(/^diff --git a\/(\S+) b\/(\S+)$/gm)];
  if (headers.length !== changes.length || headers.some((m) => m[1] !== m[2] || !paths.has(m[2]))) {
    throw new Error('The patch file headers do not match its changes');
  }
  return changes;
}

@Injectable()
export class AutomationRepairPublisherService {
  private busy = false;
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(AutomationRepairJob) private readonly jobs: Repository<AutomationRepairJob>,
    @InjectRepository(AutomationRepairJobEvent) private readonly events: Repository<AutomationRepairJobEvent>,
    private readonly settings: AutomationRepairSettingsService,
    private readonly github: AutomationRepairGithubClient,
    private readonly config: ConfigService,
    @InjectRepository(TestRun) private readonly runs: Repository<TestRun>,
    private readonly contexts: AutomationRepairContextService,
  ) {}

  async queueForRun(runId: number, jobId: number): Promise<void> {
    const job = await this.jobs.findOneBy({ id: jobId, testRunId: runId });
    if (!job || job.status !== 'patch_ready' || !job.patchDiff || !job.sourceCommit) throw new BadRequestException('Only completed patch-ready jobs can be published');
    if (job.publicationBlocked || !permitsAutomationRepair(job.triage)) throw new BadRequestException('Read-only triage must authorize automation repair before PR publication');
    if (this.config.get('AUTOMATION_REPAIR_EVIDENCE_RELEASE_READY') !== 'true') throw new BadRequestException('Draft publication is paused until the evidence-based evaluation release is approved');
    const run = await this.runs.findOneBy({ id: job.testRunId });
    if (!run?.repairAgentEnabled) throw new BadRequestException('Repair agent is off for this test run');
    const settings = await this.settings.get(job.projectId);
    if (!settings.publisherTokenConfigured) throw new BadRequestException('Save a publishing credential in project settings first');
    try { parseRepairPatch(job.patchDiff); } catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'Invalid patch'); }
    const result = await this.jobs.createQueryBuilder().update().set({ publicationStatus: 'pending', publicationError: null })
      .where('id = :id AND status = :ready AND "publicationBlocked" = false AND "attemptCount" = :attempt AND "patchDiff" = :patch AND "publicationStatus" IN (:...statuses)', { id: job.id, ready: 'patch_ready', attempt: job.attemptCount, patch: job.patchDiff, statuses: ['off', 'failed'] }).execute();
    if (!result.affected) throw new ConflictException('This proposal changed or another operation is active; refresh before publishing');
    if (result.affected) await this.events.insert({ jobId, phase: 'finished', message: 'Draft PR publication queued' });
  }

  @Interval(5000)
  async publishPending(): Promise<void> {
    if (this.busy || this.config.get('AUTOMATION_REPAIR_EVIDENCE_RELEASE_READY') !== 'true') return;
    this.busy = true;
    try {
      const job = await this.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(AutomationRepairJob);
        const next = await repo.createQueryBuilder('job').setLock('pessimistic_write').setOnLocked('skip_locked')
          .where('job.status = :ready', { ready: 'patch_ready' })
          .andWhere('job.publicationBlocked = false')
          .andWhere('EXISTS (SELECT 1 FROM test_runs r WHERE r.id = job."testRunId" AND r."repairAgentEnabled" = true)')
          .andWhere('(job.publicationStatus = :pending OR (job.publicationStatus = :publishing AND job.publicationLeaseExpiresAt < :now))', {
            pending: 'pending', publishing: 'publishing', now: new Date(),
          }).orderBy('job.createdAt', 'ASC').getOne();
        if (!next) return null;
        next.publicationStatus = 'publishing';
        next.publicationLeaseToken = randomUUID();
        next.publicationLeaseExpiresAt = new Date(Date.now() + 10 * 60_000);
        return repo.save(next);
      });
      if (job) await this.publish(job);
    } finally { this.busy = false; }
  }

  private async publish(job: AutomationRepairJob): Promise<void> {
    let token: string | null = null;
    try {
      if (job.publicationBlocked || !permitsAutomationRepair(job.triage)) throw new Error('Triage has not authorized automation repair or PR publication');
      const run = await this.runs.findOneBy({ id: job.testRunId });
      if (!run?.repairAgentEnabled) throw new Error('Repair agent was turned off for this test run');
      const stale = await this.contexts.check(job.decisionContext?.context, job.projectId, `${job.repositoryOwner}/${job.repositoryName}`);
      if (stale.length) throw new Error(stale.join(' '));
      const settings = await this.settings.get(job.projectId);
      token = await this.settings.publisherToken(job.projectId);
      if (!token) throw new Error('The publishing credential has been removed');
      const repository = `${job.repositoryOwner}/${job.repositoryName}`;
      if (!validRepairRepository(repository) || !/^[a-f\d]{40,64}$/i.test(job.sourceCommit ?? '')) {
        throw new Error('The repair repository or pinned commit is invalid');
      }
      const base = job.sourceBranch ?? settings.baseBranch;
      if (!validRepairBranch(base)) throw new Error('The PR base branch is invalid');
      const changes = parseRepairPatch(job.patchDiff ?? '');
      if (job.patchDiff!.includes(token)) throw new Error('The patch contains the publishing credential and cannot be published');
      const request = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
        await this.renewLease(job);
        if (method !== 'GET' && !(await this.runs.findOneBy({ id: job.testRunId }))?.repairAgentEnabled) throw new Error('Repair agent was turned off before publication');
        const result = await this.github.request<T>(token!, repository, path, method, body);
        if (!result) throw new Error('GitHub returned an empty response');
        return result;
      };
      const branch = `testsaurus/repair-${job.id}`;
      if (job.revision?.expectedHead && job.pullRequestUrl) {
        await this.publishRevision(job, token, repository, base, branch, request);
        return;
      }
      let commit = job.publicationCommit;
      if (commit) {
        const existing = await request<Array<{ html_url: string; head: { sha: string } }>>(`/pulls?state=all&head=${encodeURIComponent(`${job.repositoryOwner}:${branch}`)}&base=${encodeURIComponent(base)}`);
        if (existing[0]) {
          if (existing[0].head?.sha !== commit) throw new Error('The existing repair PR was changed externally');
          await this.markPublished(job, existing[0].html_url);
          return;
        }
      }
      await this.assertBaseUnchanged(request, base, job.sourceCommit!);
      if (!commit) {
        const parent = await request<{ tree: { sha: string } }>(`/git/commits/${job.sourceCommit}`);
        const tree = await request<{ truncated: boolean; tree: Array<{ path: string; mode: string; type: string; sha: string }> }>(`/git/trees/${parent.tree.sha}?recursive=1`);
        if (tree.truncated) throw new Error('The source tree is too large for safe publication');
        const entries = new Map(tree.tree.map((entry) => [entry.path, entry]));
        const updates: Array<{ path: string; mode: string; type: string; sha: string | null }> = [];
        for (const change of changes) {
          const entry = entries.get(change.path);
          if (change.oldPath && (!entry || entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode))) throw new Error(`Source file is missing or unsupported: ${change.path}`);
          if (!change.oldPath && entry) throw new Error(`New file already exists: ${change.path}`);
          let original = '';
          if (entry) {
            const blob = await request<{ content: string; encoding: string; size: number }>(`/git/blobs/${entry.sha}`);
            if (blob.encoding !== 'base64' || blob.size > 1_000_000) throw new Error(`Source file is too large or unsupported: ${change.path}`);
            original = Buffer.from(blob.content, 'base64').toString('utf8');
            if (original.includes('\0')) throw new Error('Binary files cannot be published');
          }
          const updated = applyPatch(original, change.patch, { fuzzFactor: 0, autoConvertLineEndings: false });
          if (updated === false) throw new Error(`The patch does not apply to its pinned source: ${change.path}`);
          if (!change.newPath && updated !== '') throw new Error('A deleted-file patch must remove all source content');
          const blob = change.newPath ? await request<{ sha: string }>('/git/blobs', 'POST', { content: updated, encoding: 'utf-8' }) : null;
          updates.push({ path: change.path, mode: entry?.mode ?? '100644', type: 'blob', sha: blob?.sha ?? null });
        }
        const newTree = await request<{ sha: string }>('/git/trees', 'POST', { base_tree: parent.tree.sha, tree: updates });
        const created = await request<{ sha: string }>('/git/commits', 'POST', {
          message: `Testsaurus repair #${job.id}: automation candidate`, tree: newTree.sha, parents: [job.sourceCommit],
        });
        commit = created.sha; job.publicationCommit = commit;
        const saved = await this.jobs.update({ id: job.id, publicationLeaseToken: job.publicationLeaseToken!, publicationStatus: 'publishing', publicationLeaseExpiresAt: MoreThan(new Date()) }, { publicationCommit: commit });
        if (!saved.affected) throw new Error('Publication lease was lost before branch creation');
      }
      if (!(await this.runs.findOneBy({ id: job.testRunId }))?.repairAgentEnabled) throw new Error('Repair agent was turned off before publication');
      await this.renewLease(job);
      const ref = await this.github.request<{ object: { sha: string } }>(token, repository, `/git/ref/heads/${branch}`, 'GET', undefined, true);
      if (ref && ref.object.sha !== commit) throw new Error('The repair branch was changed externally; it will not be overwritten');
      if (!ref) await request('/git/refs', 'POST', { ref: `refs/heads/${branch}`, sha: commit });
      const prs = await request<Array<{ html_url: string }>>(`/pulls?state=all&head=${encodeURIComponent(`${job.repositoryOwner}:${branch}`)}&base=${encodeURIComponent(base)}`);
      if (!prs[0]) await this.assertBaseUnchanged(request, base, job.sourceCommit!);
      const pr = prs[0] ?? await request<{ html_url: string }>('/pulls', 'POST', {
        title: `Testsaurus repair #${job.id}: ${safeText(job.failures[0]?.title ?? 'automation failure').slice(0, 160)}`,
        head: branch, base, draft: true, body: this.prBody(job),
      });
      await this.markPublished(job, pr.html_url);
    } catch (error) {
      let message = error instanceof Error ? error.message : 'Draft PR publication failed';
      message = redactRepairText(message, 1000, token ? [token] : []);
      const saved = await this.jobs.update({ id: job.id, publicationLeaseToken: job.publicationLeaseToken! }, {
        publicationStatus: 'failed', publicationError: message.slice(0, 1000),
        publicationLeaseToken: null, publicationLeaseExpiresAt: null,
      });
      if (saved.affected) await this.events.insert({ jobId: job.id, phase: 'finished', message: 'Draft PR publication failed; the proposed patch is retained for retry' });
    }
  }

  private async renewLease(job: AutomationRepairJob): Promise<void> {
    const updated = await this.jobs.update({ id: job.id, publicationStatus: 'publishing',
      publicationLeaseToken: job.publicationLeaseToken!, publicationLeaseExpiresAt: MoreThan(new Date()) },
    { publicationLeaseExpiresAt: new Date(Date.now() + 10 * 60_000) });
    if (!updated.affected) throw new Error('Publication lease was lost; no further GitHub operation will be attempted');
  }

  private async publishRevision(job: AutomationRepairJob, token: string, repository: string, base: string, branch: string, request: <T>(path: string, method?: string, body?: unknown) => Promise<T>) {
    const revision = job.revision!;
    const prs = await request<Array<{ html_url: string; state: string; merged_at: string | null; head: { sha: string; ref: string; repo?: { full_name: string } | null }; base: { ref: string } }>>(`/pulls?state=all&head=${encodeURIComponent(`${job.repositoryOwner}:${branch}`)}`);
    const pr = prs.find(p => p.html_url === job.pullRequestUrl);
    if (!pr || pr.state !== 'open' || pr.merged_at || pr.head.ref !== branch || pr.head.repo?.full_name?.toLowerCase() !== repository.toLowerCase() || pr.base.ref !== base) throw new Error('The reviewed PR is closed, merged or its branches changed');
    await this.assertBaseUnchanged(request, base, job.sourceCommit!);
    const changes = parseRepairPatch(job.patchDiff!);
    const previous = revision.previousPatch ? parseRepairPatch(revision.previousPatch, false) : [];
    const paths = [...new Set([...changes.map(c => c.path), ...previous.map(c => c.path)])];
    if (paths.length > 20) throw new Error('The revision exceeds the file review limit');
    const baseline = await request<{ tree: { sha: string } }>(`/git/commits/${job.sourceCommit}`);
    const tree = await request<{ truncated: boolean; tree: Array<{ path: string; mode: string; type: string; sha: string }> }>(`/git/trees/${baseline.tree.sha}?recursive=1`);
    if (tree.truncated) throw new Error('The baseline tree is too large');
    const entries = new Map(tree.tree.map(e => [e.path, e]));
    const additions: Array<{ path: string; contents: string }> = []; const deletions: Array<{ path: string }> = [];
    const updates: Array<{ path: string; mode: string; type: string; sha: string | null }> = [];
    for (const path of paths) {
      const entry = entries.get(path); let original = '';
      if (entry) {
        if (entry.type !== 'blob' || entry.mode !== '100644') throw new Error('Only regular text files may be revised');
        const blob = await request<{ content: string; encoding: string; size: number }>(`/git/blobs/${entry.sha}`);
        if (blob.encoding !== 'base64' || blob.size > 1000000) throw new Error('Baseline file is unsupported');
        original = Buffer.from(blob.content, 'base64').toString('utf8');
        if (original.includes('\0')) throw new Error('Binary baseline file');
      }
      const change = changes.find(c => c.path === path);
      if (change?.oldPath && !entry || change && !change.oldPath && entry) throw new Error('Cumulative patch does not match the original baseline');
      const content = change ? applyPatch(original, change.patch, { fuzzFactor: 0, autoConvertLineEndings: false }) : original;
      if (content === false) throw new Error('The cumulative patch does not apply to its baseline');
      if (change && !change.newPath && content !== '') throw new Error('A deletion must remove all source content');
      const present = change ? Boolean(change.newPath) : Boolean(entry);
      if (present) {
        if (content.includes(token)) throw new Error('Revision contains a credential');
        additions.push({ path, contents: Buffer.from(content).toString('base64') });
        const blob = await request<{ sha: string }>('/git/blobs', 'POST', { content, encoding: 'utf-8' });
        updates.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      } else { deletions.push({ path }); if (entry) updates.push({ path, mode: '100644', type: 'blob', sha: null }); }
    }
    const desired = await request<{ sha: string }>('/git/trees', 'POST', { base_tree: baseline.tree.sha, tree: updates });
    const marker = `Testsaurus repair #${job.id} attempt ${job.attemptCount}: ${createHash('sha256').update(job.patchDiff!).digest('hex')}`;
    const reconcile = async () => {
      const head = await request<{ object: { sha: string } }>(`/git/ref/heads/${branch}`);
      if (head.object.sha === revision.expectedHead) return null;
      const commit = await request<{ message: string; tree: { sha: string }; parents: Array<{ sha: string }> }>(`/git/commits/${head.object.sha}`);
      if (commit.message !== marker || commit.tree.sha !== desired.sha || commit.parents.length !== 1 || commit.parents[0].sha !== revision.expectedHead) throw new Error('The repair branch changed externally; it will not be overwritten');
      return head.object.sha;
    };
    let commit = await reconcile();
    if (!commit) {
      await this.renewLease(job);
      if (!(await this.runs.findOneBy({ id: job.testRunId }))?.repairAgentEnabled) throw new Error('Repair agent was turned off before revision publication');
      try {
        await this.assertBaseUnchanged(request, base, job.sourceCommit!);
        const created = await this.github.appendCommit(token, repository, branch, revision.expectedHead!, marker, { additions, deletions });
        if (created.tree.oid !== desired.sha) throw new Error('Revision tree differs from the checked proposal');
        commit = created.oid;
      } catch (error) { commit = await reconcile(); if (!commit) throw error; }
    }
    const saved = await this.jobs.update({ id: job.id, publicationLeaseToken: job.publicationLeaseToken!, publicationStatus: 'publishing' }, { publicationCommit: commit });
    if (!saved.affected) throw new Error('Publication lease was lost');
    job.publicationCommit = commit;
    await this.assertBaseUnchanged(request, base, job.sourceCommit!);
    await this.markPublished(job, pr.html_url);
  }

  private async assertBaseUnchanged(request: <T>(path: string, method?: string, body?: unknown) => Promise<T>, base: string, sourceCommit: string): Promise<void> {
    const current = await request<{ object: { sha: string } }>(`/git/ref/heads/${encodeURIComponent(base)}`);
    if (current.object.sha.toLowerCase() !== sourceCommit.toLowerCase()) {
      throw new Error('The base branch changed after investigation. The unvalidated patch is retained for human review; it will not be moved to newer code automatically.');
    }
  }

  private async markPublished(job: AutomationRepairJob, url: string): Promise<void> {
    const repository = `${job.repositoryOwner}/${job.repositoryName}`;
    const prUrl = new URL(url);
    if (prUrl.origin !== 'https://github.com' || prUrl.username || prUrl.password || prUrl.search || prUrl.hash
      || !prUrl.pathname.toLowerCase().startsWith(`/${repository.toLowerCase()}/pull/`)
      || !/^\d+$/.test(prUrl.pathname.slice(`/${repository}/pull/`.length))) throw new Error('GitHub returned an unexpected PR URL');
    const saved = await this.jobs.update({ id: job.id, publicationLeaseToken: job.publicationLeaseToken!,
      publicationLeaseExpiresAt: MoreThan(new Date()), publicationStatus: 'publishing' }, {
      publicationStatus: 'published', pullRequestUrl: url, publicationError: null,
      publicationLeaseToken: null, publicationLeaseExpiresAt: null,
    });
    if (!saved.affected) throw new Error('Publication lease was lost before saving the PR result');
    await this.dataSource.getRepository(AutomationRepairAttempt).update({ jobId: job.id, attemptNumber: job.attemptCount }, { publicationCommit: job.publicationCommit });
    await this.events.insert({ jobId: job.id, phase: 'finished', message: 'Draft PR available; QA validation has not run' });
  }

  private prBody(job: AutomationRepairJob): string {
    const origin = this.config.get<string>('FRONTEND_URL')?.replace(/\/$/, '');
    const link = origin ? `${origin}/projects/${job.projectId}/test-runs/${job.testRunId}?view=repair-lab` : null;
    return [
      `Automation repair candidate for ${job.failures.map((f) => safeText(f.refId)).join(', ')}.`,
      `Repair baseline: \`${job.sourceCommit}\` on \`${safeText(job.sourceBranch ?? 'master')}\`.`,
      `Failed execution SHA: ${job.executionCommit ? `\`${job.executionCommit}\`` : 'not recorded'}.`,
      job.triage ? `Triage: ${safeText(job.triage.reasoning).slice(0, 1500)}` : '',
      'QA scenarios and project tests were not run by this worker. This draft is unvalidated.',
      safeText(job.diagnosis ?? 'Review the proposed automation change.').slice(0, 3000),
      link ? `[Testsaurus repair job #${job.id}](${link})` : `Testsaurus repair job #${job.id}`,
    ].join('\n\n');
  }
}

function safeText(value: string): string { return value.replace(/@/g, '@\u200b').replace(/[\r\n]+/g, ' '); }
