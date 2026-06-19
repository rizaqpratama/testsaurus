import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ContentArea from './ContentArea';
import { useAppStore } from '@/store';

vi.mock('./SplitViewPanel', () => ({
  default: ({ testCaseId, width, onClose }: { testCaseId: number; width: number; onClose: () => void }) => (
    <div data-testid="split-view-panel" data-testcase-id={testCaseId} data-width={width}>
      <button onClick={onClose}>Close</button>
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
});