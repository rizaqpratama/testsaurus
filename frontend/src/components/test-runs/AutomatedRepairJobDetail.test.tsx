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

function show(overrides: Partial<AutomationRepairJob> = {}, configured = true, enabled = true) {
  const onPublish = vi.fn();
  render(<AutomatedRepairJobDetail run={{ projectId: 1, repairAgentEnabled: enabled } as TestRun}
    job={{ ...job, ...overrides }} settings={{ publishingConfigured: configured } as AutomationRepairSettings}
    publishing={false} onPublish={onPublish} />);
  return onPublish;
}

describe('draft PR repair outcomes', () => {
  afterEach(cleanup);

  it('shows automatic publishing progress without an initial publish step or diff viewer', () => {
    show({ patchDiff: 'raw internal diff' } as Partial<AutomationRepairJob>);
    expect(screen.getAllByRole('status').map((element) => element.textContent).join(' ')).toContain('Publishing draft PR');
    expect(screen.queryByRole('button', { name: /draft PR/ })).toBeNull();
    expect(screen.queryByText(/Proposed diff/)).toBeNull();
    expect(screen.queryByText('raw internal diff')).toBeNull();
    expect(screen.getByText('Updated the selector to match the recorded DOM.')).toBeTruthy();
  });

  it('links QA directly to the draft PR', () => {
    show({ publicationStatus: 'published', pullRequestUrl: 'https://github.com/team/tests/pull/12' });
    expect(screen.getByRole('link', { name: 'View draft PR' }).getAttribute('href')).toBe('https://github.com/team/tests/pull/12');
    expect(screen.queryByRole('button', { name: 'Retry draft PR' })).toBeNull();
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
  });

  it('offers publication recovery for a legacy unpublished fix', () => {
    show({ publicationStatus: 'off' });
    expect(screen.getByText('Publish this saved fix to continue QA review.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publish saved fix' }).hasAttribute('disabled')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Create draft PR' })).toBeNull();
  });
});
