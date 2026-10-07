'use client';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import VirtualizedScrollList from './VirtualizedScrollList';

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 40,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({
      index,
      start: index * 40,
      size: 40,
      key: index,
    })),
  }),
}));

afterEach(cleanup);

describe('VirtualizedScrollList', () => {
  it('renders virtual rows through the shared scroll container', () => {
    render(
      <VirtualizedScrollList
        count={2}
        estimateSize={40}
        testId="virtual-scroll"
        virtualListTestId="virtual-scroll-inner"
        getItemKey={(index) => `row-${index}`}
        renderRow={(index) => <div data-testid={`row-${index}`}>Row {index}</div>}
      />,
    );

    expect(screen.getByTestId('virtual-scroll')).toBeTruthy();
    expect(screen.getByTestId('virtual-scroll-inner')).toBeTruthy();
    expect(screen.getByTestId('row-0')).toBeTruthy();
    expect(screen.getByTestId('row-1')).toBeTruthy();
  });

  it('returns null when there are no rows', () => {
    const { container } = render(
      <VirtualizedScrollList
        count={0}
        renderRow={() => null}
      />,
    );

    expect(container.firstChild).toBeNull();
  });
});
