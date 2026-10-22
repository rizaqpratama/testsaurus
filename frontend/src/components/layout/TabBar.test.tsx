import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import TabBar from './TabBar';
import type { AppTab } from '@/store';

const { mockPush, mockCloseTab, mockCloseAllTestCaseTabs, mockSetActiveTab, mockUseAppStore } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockCloseTab: vi.fn(),
  mockCloseAllTestCaseTabs: vi.fn(),
  mockSetActiveTab: vi.fn(),
  mockUseAppStore: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/1/test-cases/10',
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/store', () => ({
  useAppStore: mockUseAppStore,
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, 'data-testid': testId, title, className }: any) => (
    <button onClick={onClick} data-testid={testId} title={title} className={className}>
      {children}
    </button>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockPush.mockReset();
  mockUseAppStore.mockReturnValue({
    tabs: [] as AppTab[],
    activeTabId: null as string | null,
    closeTab: mockCloseTab,
    closeAllTestCaseTabs: mockCloseAllTestCaseTabs,
    setActiveTab: mockSetActiveTab,
  });
});

afterEach(cleanup);

function setStore(overrides: Partial<{ tabs: AppTab[]; activeTabId: string | null }> = {}) {
  mockUseAppStore.mockReturnValue({
    tabs: overrides.tabs ?? [],
    activeTabId: overrides.activeTabId ?? null,
    closeTab: mockCloseTab,
    closeAllTestCaseTabs: mockCloseAllTestCaseTabs,
    setActiveTab: mockSetActiveTab,
  });
}

describe('TabBar', () => {
  it('returns null when there are no tabs', () => {
    setStore();
    const { container } = render(<TabBar />);
    expect(container.firstChild).toBeNull();
  });

  it('renders tabs when they exist', () => {
    const tabs: AppTab[] = [
      { id: 'tab1', title: 'Login Test', path: '/projects/1/test-cases/10', projectId: 1, type: 'test-case' },
      { id: 'tab2', title: 'Auth Folder', path: '/projects/1/folders/5', projectId: 1, type: 'folder' },
    ];
    setStore({ tabs, activeTabId: 'tab1' });
    render(<TabBar />);
    expect(screen.getByText('Login Test')).toBeTruthy();
    expect(screen.getByText('Auth Folder')).toBeTruthy();
  });

  it('navigates to the tab path when clicked', () => {
    const tabs: AppTab[] = [
      { id: 'tab1', title: 'Login Test', path: '/projects/1/test-cases/10', projectId: 1, type: 'test-case' },
    ];
    setStore({ tabs, activeTabId: 'tab1' });
    render(<TabBar />);
    fireEvent.click(screen.getByText('Login Test'));
    expect(mockPush).toHaveBeenCalledWith('/projects/1/test-cases/10');
  });

  it('closes tab when close button is clicked', () => {
    const tabs: AppTab[] = [
      { id: 'tab1', title: 'Login Test', path: '/projects/1/test-cases/10', projectId: 1, type: 'test-case' },
    ];
    setStore({ tabs, activeTabId: 'tab1' });
    render(<TabBar />);
    fireEvent.click(screen.getByTestId('tab-tab1-close'));
    expect(mockCloseTab).toHaveBeenCalledWith('tab1');
  });

  it('shows "Close all" button when there are test case tabs', () => {
    const tabs: AppTab[] = [
      { id: 'tab1', title: 'Login Test', path: '/projects/1/test-cases/10', projectId: 1, type: 'test-case' },
    ];
    setStore({ tabs, activeTabId: 'tab1' });
    render(<TabBar />);
    expect(screen.getByTestId('close-all-tabs')).toBeTruthy();
  });

  it('does not show "Close all" button when there are no test case tabs', () => {
    const tabs: AppTab[] = [
      { id: 'tab1', title: 'Auth Folder', path: '/projects/1/folders/5', projectId: 1, type: 'folder' },
    ];
    setStore({ tabs, activeTabId: 'tab1' });
    render(<TabBar />);
    expect(screen.queryByTestId('close-all-tabs')).toBeNull();
  });

  it('closes all test case tabs when "Close all" is clicked', () => {
    const tabs: AppTab[] = [
      { id: 'tab1', title: 'Login Test', path: '/projects/1/test-cases/10', projectId: 1, type: 'test-case' },
      { id: 'tab2', title: 'Signup Test', path: '/projects/1/test-cases/11', projectId: 1, type: 'test-case' },
    ];
    setStore({ tabs, activeTabId: 'tab1' });
    render(<TabBar />);
    fireEvent.click(screen.getByTestId('close-all-tabs'));
    expect(mockCloseAllTestCaseTabs).toHaveBeenCalled();
  });

  it('calls setActiveTab when pathname matches a tab', async () => {
    const tabs: AppTab[] = [
      { id: 'tab1', title: 'Login Test', path: '/projects/1/test-cases/10', projectId: 1, type: 'test-case' },
    ];
    setStore({ tabs, activeTabId: 'other' });
    render(<TabBar />);
    await waitFor(() => {
      expect(mockSetActiveTab).toHaveBeenCalledWith('tab1');
    });
  });
});

it('respects a pending editor navigation veto when selecting another app tab', () => {
  setStore({ tabs: [{ id: 'job-target', title: 'Other case', type: 'test-case', path: '/projects/1/test-cases/20' } as AppTab] });
  const veto = (event: Event) => event.preventDefault();
  window.addEventListener('testsaurus:before-navigation', veto);
  try {
    render(<TabBar />);
    fireEvent.click(screen.getByTestId('tab-job-target'));
    expect(mockPush).not.toHaveBeenCalled();
  } finally { window.removeEventListener('testsaurus:before-navigation', veto); }
});
