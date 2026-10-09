import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ErrorRateView from './ErrorRateView';

vi.mock('./ErrorRateWidget', () => ({
  default: ({ history, view }: any) => (
    <p>{view}: {history.latest?.failureRate ?? 'Unavailable'}</p>
  ),
}));
afterEach(cleanup);

describe('Error Rate view', () => {
  it('renders saved widget data without viewing-period controls', () => {
    render(
      <ErrorRateView
        projectId={7}
        widget={{ viewKey: 'line' } as any}
        history={{ latest: { failureRate: 30 } } as any}
      />,
    );
    expect(screen.getByText('line: 30')).toBeTruthy();
    expect(screen.queryByText('Change viewing period')).toBeNull();
  });
});
