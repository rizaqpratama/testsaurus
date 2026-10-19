import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { applyPatch, parsePatch } from 'diff';
import { TestRun } from '../test-runs/test-run.entity';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { AutomationRepairSettingsService, validRepairBranch } from './automation-repair-settings.service';
import { AutomationRepairGithubClient } from './automation-repair-github.client';
import { validRepairRepository } from './automation-repair-repository';
import { permitsAutomationRepair, redactRepairText, buildAllowsPublication } from '@testsaurus/shared';
import { ConfigService } from '@nestjs/config';
import { AutomationRepairPublishingCredentials } from './automation-repair-publishing-credentials.service';

export function parseRepairPatch(patch: string) {
  if (!patch || Buffer.byteLength(patch) > 280_000) throw new Error('The patch is empty or exceeds the publication limit');
  if (/^(?:GIT binary patch|Binary files |rename |copy |old mode |new mode )/m.test(patch)
    || /^(?:new file mode|deleted file mode) (?!100644$)/m.test(patch)) {
    throw new Error('Only ordinary text-file edits may be published');
  }
  if (/\b(?:crsr_[A-Za-z0-9_-]{10,}|github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16})\b/.test(patch)) {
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
  private readonly logger = new Logger(AutomationRepairPublisherService.name);
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(AutomationRepairJob) private readonly jobs: Repository<AutomationRepairJob>,
    @InjectRepository(AutomationRepairJobEvent) private readonly events: Repository<AutomationRepairJobEvent>,
    private readonly settings: AutomationRepairSettingsService,
    private readonly github: AutomationRepairGithubClient,
    private readonly config: ConfigService,
    @InjectRepository(TestRun) private readonly runs: Repository<TestRun>,
    private readonly publishingCredentials: AutomationRepairPublishingCredentials,
  ) {}

  async queueForRun(runId: number, jobId: number): Promise<void> {
    const job = await this.jobs.findOneBy({ id: jobId, testRunId: runId });
    if (!job || job.archivedToJobId || job.status !== 'patch_ready' || !job.patchDiff || !job.sourceCommit) throw new BadRequestException('Only completed patch-ready jobs can be published');
    if (!(job.protocolVersion === 2 ? job.buildState && buildAllowsPublication(job.buildState) : permitsAutomationRepair(job.triage))) throw new BadRequestException('Read-only triage must authorize automation repair before PR publication');
    const run = await this.runs.findOneBy({ id: job.testRunId });
    if (!run?.repairAgentEnabled) throw new BadRequestException('Repair agent is off for this test run');
    const settings = await this.settings.get(job.projectId);
    if (!settings.publishingConfigured) throw new BadRequestException('Draft PR publishing is not configured. Ask the platform administrator to configure GitHub publishing.');
    try { parseRepairPatch(job.patchDiff); } catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'Invalid patch'); }
    const result = await this.jobs.createQueryBuilder().update().set({ publicationStatus: 'pending', publicationError: null, publicationRequestedAt: new Date() })
      .where('id = :id AND "publicationStatus" IN (:...statuses)', { id: job.id, statuses: ['off', 'failed'] }).execute();
    if (result.affected) await this.events.insert({ jobId, phase: 'finished', message: 'Draft PR publication queued' });
  }

  @Interval(5000)
  async publishPending(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const job = await this.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(AutomationRepairJob);
        const next = await repo.createQueryBuilder('job').setLock('pessimistic_write').setOnLocked('skip_locked')
          .where('job.status = :ready AND job."archivedToJobId" IS NULL', { ready: 'patch_ready' })
          .andWhere('job."publicationRequestedAt" IS NOT NULL')
          .andWhere('EXISTS (SELECT 1 FROM test_runs r WHERE r.id = job."testRunId" AND r."repairAgentEnabled" = true)')
          .andWhere('(job.publicationStatus = :pending OR (job.publicationStatus = :publishing AND job.publicationLeaseExpiresAt < :now))', {
            pending: 'pending', publishing: 'publishing', now: new Date(),
          }).orderBy('job.createdAt', 'ASC').getOne();
        if (!next || !next.publicationRequestedAt) return null;
        next.publicationStatus = 'publishing';
        next.publicationLeaseToken = randomUUID();
        next.publicationLeaseExpiresAt = new Date(Date.now() + 10 * 60_000);
        return repo.save(next);
      });
      if (job) {
        this.logger.log(`Repair job ${job.id}: draft PR publication started`);
        await this.publish(job);
      }
    } finally { this.busy = false; }
  }

  private async publish(job: AutomationRepairJob): Promise<void> {
    let token: string | null = null;
    if (job.archivedToJobId || !job.publicationRequestedAt) return;
    try {
      if (!(job.protocolVersion === 2 ? job.buildState && buildAllowsPublication(job.buildState) : permitsAutomationRepair(job.triage))) throw new Error('Triage has not authorized automation repair or PR publication');
      const run = await this.runs.findOneBy({ id: job.testRunId });
      if (!run?.repairAgentEnabled) throw new Error('Repair agent was turned off for this test run');
      const settings = await this.settings.get(job.projectId);
      const repository = `${job.repositoryOwner}/${job.repositoryName}`;
      if (!validRepairRepository(repository) || !/^[a-f\d]{40,64}$/i.test(job.sourceCommit ?? '')) {
        throw new Error('The repair repository or pinned commit is invalid');
      }
      token = await this.publishingCredentials.tokenForRepository(repository);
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
        commit = created.sha;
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
      if (saved.affected) {
        await this.events.insert({ jobId: job.id, phase: 'finished', message: 'Draft PR publication failed; the proposed patch is retained for retry' });
        this.logger.warn(`Repair job ${job.id}: draft PR publication failed; see Repair Lab for details; patch retained`);
      }
    }
  }

  private async renewLease(job: AutomationRepairJob): Promise<void> {
    const updated = await this.jobs.update({ id: job.id, publicationStatus: 'publishing',
      publicationLeaseToken: job.publicationLeaseToken!, publicationLeaseExpiresAt: MoreThan(new Date()) },
    { publicationLeaseExpiresAt: new Date(Date.now() + 10 * 60_000) });
    if (!updated.affected) throw new Error('Publication lease was lost; no further GitHub operation will be attempted');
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
    await this.events.insert({ jobId: job.id, phase: 'finished', message: 'Draft PR available; QA validation has not run' });
    this.logger.log(`Repair job ${job.id}: draft PR published: ${url}; validation not run`);
  }

  private prBody(job: AutomationRepairJob): string {
    const origin = this.config.get<string>('FRONTEND_URL')?.replace(/\/$/, '');
    const link = origin ? `${origin}/projects/${job.projectId}/test-runs/${job.testRunId}?view=repair-lab` : null;
    return [
      `Automation repair candidate for ${job.failures.length} failed cases: ${job.failures.slice(0,100).map((f) => safeText(f.refId).slice(0,100)).join(', ')}${job.failures.length > 100 ? `; ${job.failures.length - 100} more in the build report` : ''}.`,
      `Repair baseline: \`${job.sourceCommit}\` on \`${safeText(job.sourceBranch ?? 'master')}\`.`,
      `Failed execution SHA: ${job.executionCommit ? `\`${job.executionCommit}\`` : 'not recorded'}.`,
      job.buildState ? job.buildState.batches.flatMap((batch) => batch.findings.map((finding) => { const outcome = batch.outcomes.find((entry) => entry.itemId === finding.itemId); const failure = job.failures.find((entry) => entry.itemId === finding.itemId); return `${safeText(failure?.refId ?? String(finding.itemId))}: ${safeText(outcome?.summary ?? finding.triage.summary ?? finding.triage.reasoning).slice(0, 240)} (${outcome?.status ?? finding.triage.action})`; })).slice(0,100).join('\n') + (job.failures.length > 100 ? '\nAdditional outcomes are in the complete build report.' : '') : '',
      job.triage ? `Triage: ${safeText(job.triage.reasoning).slice(0, 1500)}` : '',
      'QA scenarios and project tests were not run by this worker. This draft is unvalidated.',
      safeText(job.diagnosis ?? 'Review the proposed automation change.').slice(0, 3000),
      link ? `[Testsaurus repair job #${job.id}](${link})` : `Testsaurus repair job #${job.id}`,
    ].join('\n\n');
  }
}

function safeText(value: string): string { return value.replace(/@/g, '@\u200b').replace(/[\r\n]+/g, ' '); }
