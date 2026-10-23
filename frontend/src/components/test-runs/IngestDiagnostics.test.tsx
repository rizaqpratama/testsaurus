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
    expect(screen.getByRole('alert').textContent).toContain('reference was unambiguous');
    expect(screen.getByText('REF#0 -> REF: contract drift')).toBeTruthy();
  });

  it('shows unattributed failed evidence separately from item counts', () => {
    render(<IngestDiagnostics diagnostics={{ driftedRefs: ['REF#0: duplicate_ref'], unattributedResults: [
      { tcRefId: 'REF#0', title: 'row', status: 'failed', reason: 'duplicate_ref' },
      { tcRefId: 'REF#0', title: 'row', status: 'passed', reason: 'duplicate_ref' },
    ] }} />);
    expect(screen.getByRole('alert').textContent).toContain('2 reported result(s)');
    expect(screen.getByRole('alert').textContent).toContain('1 failed or errored');
    expect(screen.getByText('REF#0: failed (duplicate_ref)')).toBeTruthy();
  });
});
