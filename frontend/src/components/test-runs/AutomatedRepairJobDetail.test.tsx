import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { TestRun } from '@/types';
import type { AutomationRepairJob, AutomationRepairSettings } from '@/lib/api/automation-repairs';
import { AutomatedRepairJobDetail } from './AutomatedRepairJobDetail';

const job: AutomationRepairJob = {
  projectId: 1, testRunId: 116, executionId: 601, statusMessage: null, attemptCount: 1, result: null, errorMessage: null,
  createdAt: '2026-10-16T00:00:00Z', updatedAt: '2026-10-16T00:00:00Z', finishedAt: '2026-10-16T00:00:00Z',
  id: 91, status: 'patch_ready', phase: 'finished', publicationStatus: 'pending',
  repositoryOwner: 'team', repositoryName: 'tests', sourceBranch: 'master',
  sourceCommit: 'a'.repeat(40), diagnosis: 'Updated the selector to match the recorded DOM.',
  triage: { baselineState: 'defect_present', cause: 'automation_defect', action: 'repair', repeatability: 'unknown', confidence: 'high', reasoning: 'The selector is outdated.', evidence: ['tests/login.py'], limitations: [] },
};

function show(overrides: Partial<AutomationRepairJob> = {}, configured = true, enabled = true, canManage = true) {
  const onPublish = vi.fn();
  render(<AutomatedRepairJobDetail run={{ projectId: 1, repairAgentEnabled: enabled } as TestRun}
    job={{ ...job, ...overrides }} settings={{ publishingConfigured: configured } as AutomationRepairSettings}
    publishing={false} onPublish={onPublish} canManage={canManage} />);
  return onPublish;
}

describe('draft PR repair outcomes', () => {
  afterEach(cleanup);
  it('shows capped coverage without implying overflow cases are still queued',()=>{
    show({protocolVersion:2,status:'triaged',publicationStatus:'off',progress:{total:20,totalFailures:60,excluded:40,caseLimit:20,reviewed:20,prepared:0,needsAction:20,unprocessed:0,complete:true},
      cases:[{itemId:21,refId:'TC-21',title:'Overflow failure',investigationStatus:'excluded_by_limit',outlineIndex:null,background:null,steps:[],errorLog:null,artifacts:[]}]});
    expect(screen.getByText(/20 of 60 failures reviewed/)).toBeTruthy();
    expect(screen.getByRole("article", { name: "Finding for TC-21" }).textContent).toContain("No automatic follow-up");
    expect(screen.queryByText(/Not yet reviewed/)).toBeNull();
  });

  it('renders structured provider execution metadata without treating objects as React children',()=>{
    show({attempts:[{id:1,jobId:91,attemptNumber:1,workerId:'worker',startedAt:null,finishedAt:null,status:'triaged',phase:'finished',
      sourceCommit:null,sessionId:null,diagnosis:null,result:null,runtimeMetadata:{harness:'opencode',providerSelection:{triage:'google'},
        executions:[{id:'execution',phase:'triage',batch:0,sequence:2,provider:'google',requestedModel:'gemini-fixture',status:'completed',
          startedAt:'2026-10-20T00:00:00Z',usage:null}]}}]});
    expect(screen.getByText('worker')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy diagnostics for attempt #1' })).toBeTruthy();
    expect(screen.queryByText('providerSelection')).toBeNull();
    expect(screen.queryByText(/Requested model: gemini-fixture/)).toBeNull();
  });

  it('keeps operator execution traces out of the repair report', () => {
    show({},true,true,true);
    expect(screen.queryByText('Execution trace')).toBeNull();
    expect(screen.queryByRole('button',{name:'Load trace'})).toBeNull();
  });

  it('shows background progress after publication was requested', () => {
    show({ patchDiff: 'raw internal diff' } as Partial<AutomationRepairJob>);
    expect(screen.getAllByRole('status').map((element) => element.textContent).join(' ')).toContain('Publishing draft PR');
    expect(screen.queryByRole('button', { name: /draft PR/ })).toBeNull();
    expect(screen.queryByText(/Proposed diff/)).toBeNull();
    expect(screen.queryByText('raw internal diff')).toBeNull();
    expect(screen.getByText('Updated the selector to match the recorded DOM.')).toBeTruthy();
  });

  it('links QA directly to the draft PR', () => {
    show({ publicationStatus: 'published', pullRequestUrl: 'https://github.com/team/tests/pull/12' });
    expect(screen.getByRole('link', { name: 'Review draft PR' }).getAttribute('href')).toBe('https://github.com/team/tests/pull/12');
    expect(screen.queryByRole('button', { name: 'Retry draft PR' })).toBeNull();
  });

  it('opens the local validation handoff from the primary actions', () => {
    show({ publicationStatus: 'published', pullRequestUrl: 'https://github.com/team/tests/pull/12' });
    const disclosure = screen.getByText('Validate locally', { selector: 'summary span' }).closest('details');
    expect(disclosure?.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /^Validate locally$/ }));
    expect(disclosure?.open).toBe(true);
    expect(screen.getByText('Not validated')).toBeTruthy();
  });

  it('retries publication without offering a new investigation', () => {
    const publish = show({ publicationStatus: 'failed', publicationError: 'Repository access denied' });
    expect(screen.getByText('Repository access denied')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry draft PR' }));
    expect(publish).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Retry investigation' })).toBeNull();
  });

  it('explains missing platform setup and disables retry without asking for a PAT', () => {
    show({ publicationStatus: 'failed' }, false);
    expect(screen.getByText('Draft PR publishing unavailable')).toBeTruthy();
    expect(screen.getByText(/Ask the platform administrator/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry draft PR' }).hasAttribute('disabled')).toBe(true);
    expect(screen.queryByLabelText(/token/i)).toBeNull();
  });

  it('keeps publication paused when the run opts out', () => {
    show({}, true, false);
    expect(screen.getAllByRole('status').map((element) => element.textContent).join(' ')).toContain('paused');
    expect(screen.getByText(/resume queued investigations or pending PR publication/)).toBeTruthy();
  });

  it.each([false, true])('never promises to resume a cancelled investigation (enabled=%s)', (enabled) => {
    show({ status: 'cancelled', publicationStatus: 'off' }, true, enabled);
    expect(screen.getByText(/This investigation was cancelled and cannot resume/)).toBeTruthy();
    expect(screen.getByText(/Use a new build for a new investigation/)).toBeTruthy();
    expect(screen.queryByText(/Enable it in run settings to resume/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create draft PR' })).toBeNull();
  });

  it('explains that a queued investigation resumes after re-enabling', () => {
    show({ status: 'queued', publicationStatus: 'off' }, true, false);
    expect(screen.getByText(/resume queued investigations or pending PR publication/)).toBeTruthy();
    expect(screen.queryByText(/This investigation was cancelled/)).toBeNull();
  });

  it('offers explicit PR creation after review of a saved fix', () => {
    const publish = show({ publicationStatus: 'off' });
    expect(screen.getByText('Review the case outcomes and prepared changes, then create a draft PR when ready.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create draft PR' }).hasAttribute('disabled')).toBe(false);
    expect(publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Create draft PR' }));
    expect(publish).toHaveBeenCalledOnce();
  });
  it('offers no PR action for a completed diagnosis without changes', () => {
    show({ status: 'triaged', publicationStatus: 'off', triage: null });
    expect(screen.queryByRole('button', { name: 'Create draft PR' })).toBeNull();
  });
  it('lets QA request a draft PR when completed triage recommends an automation fix', () => {
    const publish=show({status:'triaged',protocolVersion:2,publicationStatus:'off',triage:null,
      progress:{total:2,reviewed:2,recommended:1,prepared:0,needsAction:1,unprocessed:0,complete:true}});
    expect(screen.getByText('Ready for QA review')).toBeTruthy();
    const button=screen.getByRole('button',{name:'Create draft PR'});
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(publish).not.toHaveBeenCalled();
    fireEvent.click(button);expect(publish).toHaveBeenCalledOnce();
  });
  it('finishes a zero-recommendation review without offering or encouraging PR preparation', () => {
    const publish=show({status:'triaged',protocolVersion:2,publicationStatus:'off',triage:null,
      progress:{total:11,reviewed:11,recommended:0,prepared:0,needsAction:11,unprocessed:0,complete:true}});
    expect(screen.getByText('Investigation complete')).toBeTruthy();
    expect(screen.getByText(/No automation fix recommended/)).toBeTruthy();
    expect(screen.queryByRole('button',{name:/draft PR/})).toBeNull();
    expect(screen.queryByText(/choose Create draft PR/)).toBeNull();
    expect(screen.queryByText('Fix preparation blocked')).toBeNull();
    expect(screen.getByRole('heading',{name:'Case outcomes'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'View evidence'})).toBeNull();
    expect(publish).not.toHaveBeenCalled();
  });
  it('uses the server recommendation count even when eligible case details are not loaded', () => {
    show({status:'triaged',protocolVersion:2,publicationStatus:'off',triage:null,cases:[],caseCount:60,
      progress:{total:20,reviewed:20,recommended:1,prepared:0,needsAction:19,unprocessed:0,complete:true}});
    expect(screen.getByRole('button',{name:'Create draft PR'}).hasAttribute('disabled')).toBe(false);
  });
  it('hides PR preparation until the investigation has finished even with a recommendation', () => {
    show({status:'triaged',protocolVersion:2,publicationStatus:'off',triage:null,
      progress:{total:2,reviewed:1,recommended:1,prepared:0,needsAction:0,unprocessed:1,complete:false}});
    expect(screen.queryByRole('button',{name:'Create draft PR'})).toBeNull();
  });
  it('shows requested preparation progress and prevents a second request', () => {
    show({status:'running',protocolVersion:2,repairRequested:true,publicationStatus:'off'});
    expect(screen.getByText('Preparing draft PR')).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Create draft PR'})).toBeNull();
  });
  it('distinguishes a blocked fix from a failed attempt to publish a patch', () => {
    show({status:'needs_human',protocolVersion:2,repairRequested:true,publicationStatus:'failed',publicationError:'No safe automation fix was prepared.'});
    expect(screen.getByText('Fix preparation blocked')).toBeTruthy();
    expect(screen.queryByText('Draft PR publication failed')).toBeNull();
    expect(screen.queryByRole('button',{name:'Retry draft PR'})).toBeNull();
  });

  it('requires complete build coverage and at least one prepared change', () => {
    show({ protocolVersion: 2, publicationStatus: 'off', progress: { total: 2, reviewed: 2, prepared: 0, needsAction: 2, unprocessed: 0, complete: true } });
    expect(screen.getByRole('button', { name: 'Create draft PR' }).hasAttribute('disabled')).toBe(true);
  });

  it('blocks PR creation for a user without test-run write permission', () => {
    const publish = show({ publicationStatus: 'off' }, true, true, false);
    const button = screen.getByRole('button', { name: 'Create draft PR' });
    expect(button.hasAttribute('disabled')).toBe(true);
    fireEvent.click(button); expect(publish).not.toHaveBeenCalled();
  });

  it.each(['queued', 'running'] as const)('keeps evidence available but hides prompt handoffs while %s', (status) => {
    show({ status, publicationStatus: 'off' });
    expect(screen.getByRole('heading', { name: 'Case outcomes' })).toBeTruthy();
    expect(screen.queryByText('Continue investigation locally')).toBeNull();
    expect(screen.queryByText('Validate locally')).toBeNull();
    expect(screen.queryByText('Preview updated prompt')).toBeNull();
  });

});
