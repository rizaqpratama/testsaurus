import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import IngestDiagnostics from './IngestDiagnostics';

afterEach(cleanup);

describe('ingest diagnostics', () => {
  it('hides the callout for a report without warnings', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: [], unattributedResults: [] }} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains attributed drift without inventing an unmatched outcome', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: ['REF#0 -> REF: contract drift'], unattributedResults: [] }} />);
    expect(screen.getByRole('alert').textContent).toContain('matched despite different scenario definitions');
    expect(screen.getByRole('alert').textContent).not.toContain('could not be matched');
    expect(screen.getByText('Matched results with different definitions')).toBeTruthy();
    expect(screen.getByText(/Align the case definitions/)).toBeTruthy();
    expect(screen.getByText('REF#0 -> REF: contract drift')).toBeTruthy();
  });

  it('shows unattributed failed evidence separately from item counts', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: ['REF#0: duplicate_ref'], unattributedResults: [
      { tcRefId: 'REF#0', title: 'row', status: 'failed', reason: 'duplicate_ref' },
      { tcRefId: 'REF#0', title: 'row', status: 'passed', reason: 'duplicate_ref' },
    ] }} />);
    expect(screen.getByRole('alert').textContent).toContain('2 reported results');
    expect(screen.getByRole('alert').textContent).toContain('1 failed or errored');
    expect(screen.getByText('Review 1 action item')).toBeTruthy();
    expect(screen.getByText('2 reported results')).toBeTruthy();
    expect(screen.getByText(/For retries, publish one final JUnit result/)).toBeTruthy();
    expect(screen.getByText('REF#0: failed (duplicate_ref)')).toBeTruthy();
  });

  it('compares reported and selected row references and links the owning case', () => {
    render(<IngestDiagnostics projectId={8} testRunId={42} items={[
      { testCaseId: 17, tcRefId: 'SORT-201#0' }, { testCaseId: 17, tcRefId: 'SORT-201#2' },
    ]} diagnostics={{ driftedRefs: ['SORT-201#1: index_mismatch'], unattributedResults: [
      { tcRefId: 'SORT-201#1', title: 'Delivery row', status: 'failed', reason: 'index_mismatch' },
    ] }} />);
    expect(screen.getByText('Scenario and outline rows differ')).toBeTruthy();
    expect(screen.getByText(/Row indexes start at #0 and follow source order/)).toBeTruthy();
    expect(screen.getByText('Selected in this build')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open SORT-201#1 test case' }).getAttribute('href')).toBe('/projects/8/test-cases/17');
    expect(screen.getByRole('link', { name: 'Open SORT-201#2 test case' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Review next build settings' }).getAttribute('href')).toBe('/projects/8/test-runs/42/settings');
  });

  it('does not invent a case link for an unknown reference or an ambiguous case identity', () => {
    render(<IngestDiagnostics projectId={8} items={[
      { testCaseId: 17, tcRefId: 'SORT-201' }, { testCaseId: 18, tcRefId: 'SORT-201' },
    ]} diagnostics={{ driftedRefs: [], unattributedResults: [
      { tcRefId: 'SORT-999', title: 'Same title', status: 'failed', reason: 'unmatched' },
      { tcRefId: 'SORT-201', title: 'Same title', status: 'failed', reason: 'ambiguous' },
    ] }} />);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByText('Reported cases are outside the selection')).toBeTruthy();
    expect(screen.getByText(/A matching title does not override/)).toBeTruthy();
    expect(screen.getByText('The case identity is ambiguous')).toBeTruthy();
  });

  it('gives reporting setup guidance when references are missing', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: [], unattributedResults: [
      { tcRefId: null, title: 'A scenario without identity', status: 'passed', reason: 'unmatched' },
    ] }} />);
    expect(screen.getByText('Test references are missing')).toBeTruthy();
    expect(screen.getByText(/Check the reporting library version, project ID, API URL and API-key access/)).toBeTruthy();
    expect(screen.getByText('Reported scenarios: A scenario without identity')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('0 failed or errored');
  });

  it('distinguishes malformed references and competing results from missing selections', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: [], unattributedResults: [
      { tcRefId: 'FLOW-77#bad', title: null, status: 'error', reason: 'invalid_ref' },
      { tcRefId: 'FLOW-78#0', title: null, status: 'failed', reason: 'conflicting_results' },
    ] }} />);
    expect(screen.getByText('Invalid reference format')).toBeTruthy();
    expect(screen.getByText('Competing results for one case')).toBeTruthy();
    expect(screen.getByText(/without discarding failure evidence/)).toBeTruthy();
  });

  it('explains missing results and interrupted execution without saying they were attributed', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: [
      'PAY-12: missing rerun result; previous outcome retained',
      'PAY-13: attempt interrupted before results arrived; previous outcome retained',
    ], unattributedResults: [] }} />);
    expect(screen.getByText('Selected tests did not report a result')).toBeTruthy();
    expect(screen.getByText('Execution ended before results arrived')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).not.toContain('matched despite');
  });

  it('does not add a second action for the warning accompanying an identity-less attempt result', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: ['Unknown: unexpected or duplicate attempt result'], unattributedResults: [
      { tcRefId: null, title: null, status: 'error', reason: 'attempt_selection_mismatch' },
    ] }} />);
    expect(screen.getByText('Review 1 action item')).toBeTruthy();
    expect(screen.getByText('Test references are missing')).toBeTruthy();
    expect(screen.queryByText('Results do not match the dispatched selection')).toBeNull();
  });

  it('keeps unknown diagnostic messages visible with a safe generic next step', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: ['An older reporter warning'], unattributedResults: [
      { tcRefId: 'PAY-14', title: null, status: 'failed', reason: 'future_reason' },
    ] }} />);
    expect(screen.getByText('Review 1 action item')).toBeTruthy();
    expect(screen.getByText('Other report differences')).toBeTruthy();
    expect(screen.getByText(/Review the technical details and runner logs/)).toBeTruthy();
    expect(screen.getByText('An older reporter warning')).toBeTruthy();
    expect(screen.getByText('PAY-14: failed (future_reason)')).toBeTruthy();
  });
});
