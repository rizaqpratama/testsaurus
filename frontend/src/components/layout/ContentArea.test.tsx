import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ContentArea from './ContentArea';
import { useAppStore } from '@/store';

vi.mock('./SplitViewPanel', () => ({
  default: ({ testCaseId, width, onClose }: { testCaseId: number; width: number; onClose: () => void }) => (
    <div data-testid="split-view-panel" data-testcase-id={testCaseId} data-width={width}>
      <button data-split-view-close aria-label="Close split view" onClick={onClose}>Close</button>
    </div>
  ),
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(),
}));

const mockUseAppStore = vi.mocked(useAppStore);

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('ContentArea', () => {
  it('renders children', () => {
    mockUseAppStore.mockReturnValue({ splitView: { open: false, testCaseId: null, width: 480 }, closeSplitView: vi.fn(), setSplitViewWidth: vi.fn() });
    render(<ContentArea><p>Test Content</p></ContentArea>);
    expect(screen.getByText('Test Content')).toBeTruthy();
  });

  it('does not render split view panel when splitView.open is false', () => {
    mockUseAppStore.mockReturnValue({ splitView: { open: false, testCaseId: null, width: 480 }, closeSplitView: vi.fn(), setSplitViewWidth: vi.fn() });
    render(<ContentArea><p>Test Content</p></ContentArea>);
    expect(screen.queryByTestId('split-view-panel')).toBeNull();
  });

  it('renders split view panel when splitView.open is true and testCaseId is set', () => {
    mockUseAppStore.mockReturnValue({ splitView: { open: true, testCaseId: 42, width: 500 }, closeSplitView: vi.fn(), setSplitViewWidth: vi.fn() });
    render(<ContentArea><p>Test Content</p></ContentArea>);
    const panel = screen.getByTestId('split-view-panel');
    expect(panel).toBeTruthy();
    expect(panel.getAttribute('data-testcase-id')).toBe('42');
    expect(panel.getAttribute('data-width')).toBe('500');
  });

  it('does not render split view panel when testCaseId is null even if open is true', () => {
    mockUseAppStore.mockReturnValue({ splitView: { open: true, testCaseId: null, width: 480 }, closeSplitView: vi.fn(), setSplitViewWidth: vi.fn() });
    render(<ContentArea><p>Test Content</p></ContentArea>);
    expect(screen.queryByTestId('split-view-panel')).toBeNull();
  });

  it('renders the divider when split view is open', () => {
    mockUseAppStore.mockReturnValue({ splitView: { open: true, testCaseId: 1, width: 480 }, closeSplitView: vi.fn(), setSplitViewWidth: vi.fn() });
    render(<ContentArea><p>Test Content</p></ContentArea>);
    const divider = document.querySelector('.cursor-col-resize');
    expect(divider).toBeTruthy();
  });

  it('moves focus into Split View and restores the originating link without resetting list scroll', () => {
    const closed = { splitView: { open: false, testCaseId: null, width: 480 }, closeSplitView: vi.fn(), setSplitViewWidth: vi.fn() };
    mockUseAppStore.mockReturnValue(closed);
    const children = <a href="/case/42">Review case</a>;
    const view = render(<ContentArea>{children}</ContentArea>);
    const link = screen.getByRole('link', { name: 'Review case' });
    const main = document.querySelector('main')!;
    main.scrollTop = 300;
    link.focus();
    mockUseAppStore.mockReturnValue({ ...closed, splitView: { open: true, testCaseId: 42, width: 480 } });
    view.rerender(<ContentArea>{children}</ContentArea>);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close split view' }));
    mockUseAppStore.mockReturnValue(closed);
    view.rerender(<ContentArea>{children}</ContentArea>);
    expect(document.activeElement).toBe(link);
    expect(main.scrollTop).toBe(300);
  });

  it('focuses the search field when the originating case is no longer in the queue', () => {
    const closed = { splitView: { open: false, testCaseId: null, width: 480 }, closeSplitView: vi.fn(), setSplitViewWidth: vi.fn() };
    mockUseAppStore.mockReturnValue(closed);
    const view = render(<ContentArea><a key="case-42" href="/case/42">Review case</a><input type="search" aria-label="Review search" /></ContentArea>);
    screen.getByRole('link', { name: 'Review case' }).focus();
    mockUseAppStore.mockReturnValue({ ...closed, splitView: { open: true, testCaseId: 42, width: 480 } });
    view.rerender(<ContentArea><a key="case-42" href="/case/42">Review case</a><input type="search" aria-label="Review search" /></ContentArea>);
    mockUseAppStore.mockReturnValue(closed);
    view.rerender(<ContentArea><a key="queue" href="/review">Stale queue</a><input type="search" aria-label="Review search" /></ContentArea>);
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Review search' }));
  });
});
