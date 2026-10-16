import { describe, expect, it } from 'vitest';
import type { AutomationRepairJobView as Job } from '@testsaurus/shared';
import { buildRepairAgentPrompt, relatedRepairs, repairFinding, repairReportPath } from './repair-handoff';

const job = { id: 10, projectId: 1, testRunId: 116, executionId: 165, executionIndex: 9, repositoryOwner: 'team', repositoryName: 'qa',
  sourceBranch: 'fix/dashboard', sourceCommit: 'a'.repeat(40), executionCommit: 'b'.repeat(40), publicationCommit: 'c'.repeat(40),
  pullRequestUrl: 'https://github.com/team/qa/pull/17', status: 'patch_ready', cases: [{ itemId: 1, refId: 'TC-1', title: 'Dashboard loads', outlineIndex: null,
    steps: [{ keyword: 'When', text: 'open dashboard' }], errorLog: 'selector not found', background: null,
    resultsPath: '/projects/1/test-runs/116/test-cases/44?build=9&item=1&repairJob=10', artifacts: [{ id: 4, name: 'Screenshot', mimeType: 'image/png', path: '/api/artifacts/screenshot.png' }] }] } as Job;

describe('local-agent handoff', () => {
  it('carries the selected job’s revisions, exact scenarios, PR and accessible evidence', () => {
    const prompt = buildRepairAgentPrompt(job, 'http://localhost:3000');
    for (const expected of ['TC-1', 'open dashboard', 'selector not found', 'pull/17', 'a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40), '/api/artifacts/screenshot.png', 'repairJob=10', 'Not recorded', 'Do not change code']) expect(prompt).toContain(expected);
  });
  it('supports missing context without fabricating a PR or diagnosis from worker errors', () => {
    const prompt = buildRepairAgentPrompt({ ...job, pullRequestUrl: null, triage: null, status: 'failed', cases: [], publicationCommit: null }, 'http://localhost:3000');
    expect(prompt).toContain('No PR is available');
    expect(prompt).toContain('No diagnosis established');
    expect(buildRepairAgentPrompt({ ...job, sourceCommit: null, sourceBranch: null, executionCommit: null }, 'http://localhost:3000')).toContain('Not recorded');
    expect(prompt).not.toContain('pull/17');
  });
  it('redacts credentials, strips URL capabilities, and excludes diff text', () => {
    const prompt = buildRepairAgentPrompt({ ...job, triage: { summary: 'AUTOMATION_REPAIR_WORKER_TOKEN=private-value https://evidence.test/img?X-Amz-Signature=private-signature\ndiff --git a/test b/test\n+secret patch' } as Job['triage'] }, 'http://localhost:3000');
    expect(prompt).not.toContain('private-value'); expect(prompt).not.toContain('private-signature'); expect(prompt).not.toContain('secret patch');
  });
  it('bounds large contexts without truncating the instructions or dropping scenario references', () => {
    const cases = Array.from({ length: 20 }, (_, index) => ({ ...job.cases![0], itemId: index, refId: `TC-${index}`, steps: 'x'.repeat(9000), errorLog: 'y'.repeat(9000) }));
    const prompt = buildRepairAgentPrompt({ ...job, cases }, 'http://localhost:3000');
    expect(prompt.length).toBeLessThan(40000); expect(prompt).toContain('TC-19'); expect(prompt).toContain('Never include secrets');
  });
  it('does not invent summaries for legacy reports and translates known worker failures', () => {
    expect(repairFinding(job)).toContain('Detailed diagnosis');
    expect(repairFinding({ ...job, status: 'failed', diagnosis: 'Invalid triage report' })).toContain('could not be processed');
    expect(repairReportPath(job)).toContain('build=9');
  });
  it('distinguishes related case coverage without treating matching cases as equivalent fixes', () => {
    const other = { ...job, id: 12, pullRequestUrl: null };
    expect(relatedRepairs(job, [job, other])[0]).toMatchObject({ exactCases: true, overlap: 1 });
    expect(relatedRepairs(job, [{ ...other, executionId: 166 }])).toEqual([]);
    expect(relatedRepairs(job, [{ ...other, cases: [...job.cases!, { ...job.cases![0], itemId: 2 }] }])[0].exactCases).toBe(false);
  });
});
