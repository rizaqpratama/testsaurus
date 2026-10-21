import { describe, expect, it } from 'vitest';
import type { AutomationRepairJobView as Job } from '@testsaurus/shared';
import { automationFixRecommendedCount, buildRepairAgentPrompt, relatedRepairs, repairFinding, repairHandoffMode, repairNextAction, repairReportPath } from './repair-handoff';

const job = { id: 10, projectId: 1, testRunId: 116, executionId: 165, executionIndex: 9, repositoryOwner: 'team', repositoryName: 'qa',
  sourceBranch: 'fix/dashboard', sourceCommit: 'a'.repeat(40), executionCommit: 'b'.repeat(40), publicationCommit: 'c'.repeat(40),
  pullRequestUrl: 'https://github.com/team/qa/pull/17', status: 'patch_ready', cases: [{ itemId: 1, refId: 'TC-1', title: 'Dashboard loads', outlineIndex: null,
    steps: [{ keyword: 'When', text: 'open dashboard' }], errorLog: 'selector not found', background: null,
    resultsPath: '/projects/1/test-runs/116/test-cases/44?build=9&item=1&repairJob=10', artifacts: [{ id: 4, name: 'Screenshot', mimeType: 'image/png', path: '/api/artifacts/screenshot.png' }] }] } as Job;

describe('local-agent handoff', () => {
  it('keeps recommendation counts distinct from prepared changes and avoids PR instructions for zero eligible fixes', () => {
    const reviewed={...job,status:'triaged' as const,protocolVersion:2,pullRequestUrl:null,repairRequested:false,
      progress:{total:2,reviewed:2,recommended:0,prepared:0,needsAction:2,unprocessed:0,complete:true}};
    expect(repairFinding(reviewed)).toContain('No automation fix recommended');
    expect(repairNextAction(reviewed)).not.toContain('Create draft PR');
    const eligible={...reviewed,progress:{...reviewed.progress,recommended:1,needsAction:1}};
    expect(repairFinding(eligible)).toContain('1 automation fix recommended');
    expect(repairFinding(eligible)).not.toContain('changes prepared');
    expect(repairNextAction(eligible)).toContain('Create draft PR');
  });
  it('only infers a zero recommendation count from older responses when all reviewed findings are loaded', () => {
    const reviewed={...job,progress:{total:2,reviewed:2,prepared:0,needsAction:2,unprocessed:0,complete:true},
      cases:[{...job.cases![0],finding:{baselineState:'unknown',cause:'unknown',action:'investigate',repeatability:'unknown',confidence:'medium',reasoning:'Need evidence',evidence:[],limitations:[]} as NonNullable<Job['cases']>[number]['finding']}]};
    expect(automationFixRecommendedCount(reviewed)).toBeUndefined();
    expect(automationFixRecommendedCount({...reviewed,progress:{...reviewed.progress,reviewed:1}})).toBe(0);
    expect(automationFixRecommendedCount({...reviewed,progress:{...reviewed.progress,recommended:1}})).toBe(1);
  });
  it('carries the selected job’s revisions, exact scenarios, PR and accessible evidence', () => {
    const prompt = buildRepairAgentPrompt(job, 'http://localhost:3000');
    for (const expected of ['TC-1', 'open dashboard', 'selector not found', 'pull/17', 'a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40), '/api/artifacts/screenshot.png', 'repairJob=10', 'No saved case diagnosis', 'Do not change code']) expect(prompt).toContain(expected);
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
    expect(prompt.length).toBeLessThan(30000); expect(prompt).toContain('TC-19'); expect(prompt).toContain('Never include secrets');
  });
  it('continues from the current findings and blockers instead of repeating a full scenario dump', () => {
    const finding = { cause: 'unknown', action: 'investigate', repeatability: 'unknown', confidence: 'medium', summary: 'Latest worker finding', reasoning: 'Earlier detailed reasoning', evidence: [], limitations: ['Missing failure screenshot'], sourceReferences: [{ path: 'tests/login.py', line: 42 }] } as NonNullable<Job['cases']>[number]['finding'];
    const cases = [
      { ...job.cases![0], finding, background: 'LONG_RECORDED_BACKGROUND', steps: 'LONG_RECORDED_STEPS' },
      { ...job.cases![0], itemId: 2, refId: 'PREPARED-2', preparation: { status: 'prepared' as const, summary: 'Patched selector' } },
      { ...job.cases![0], itemId: 3, refId: 'FIXED-3', finding: { ...finding!, action: 'already_fixed' as const } },
    ];
    const prompt = buildRepairAgentPrompt({ ...job, pullRequestUrl: null, status: 'triaged', caseCount: 3, cases }, 'http://localhost:3000');
    for (const text of ['Latest worker finding', 'Missing failure screenshot', 'tests/login.py', 'investigate', 'medium', 'snapshot', 'Local work does not sync']) expect(prompt).toContain(text);
    for (const text of ['LONG_RECORDED_BACKGROUND', 'LONG_RECORDED_STEPS', 'PREPARED-2', 'FIXED-3', 'No prepared change recorded']) expect(prompt).not.toContain(text);
    expect(prompt).toContain('"preparedOrAlreadyFixedExcluded": 2');
    const validation = buildRepairAgentPrompt({ ...job, caseCount: 3, cases }, 'http://localhost:3000');
    expect(validation).toContain('PREPARED-2');
    expect(validation).toContain('FIXED-3');
  });
  it('explains unavailable and truncated case coverage without implying omitted cases were reviewed', () => {
    const cases = Array.from({ length: 55 }, (_, index) => ({ ...job.cases![0], refId: `TC-${index}` }));
    const prompt = buildRepairAgentPrompt({ ...job, caseCount: 60, cases }, 'http://localhost:3000');
    expect(prompt).toContain('"included": 50');
    expect(prompt).toContain('"omitted": 10');
    expect(prompt).toContain('TC-49');
    expect(prompt).not.toContain('TC-50');
  });
  it('offers local work only after processing, and prioritizes PR validation for terminal reports', () => {
    expect(repairHandoffMode({ ...job, status: 'running' })).toBeNull();
    expect(repairHandoffMode({ ...job, status: 'queued', pullRequestUrl: null })).toBeNull();
    expect(repairHandoffMode(job)).toBe('validate');
    expect(repairHandoffMode({ ...job, pullRequestUrl: null, status: 'triaged' })).toBe('investigate');
    expect(repairHandoffMode({ ...job, pullRequestUrl: null, cases: [{ ...job.cases![0], preparation: { status: 'prepared', summary: 'Fixed' } }] })).toBeNull();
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
