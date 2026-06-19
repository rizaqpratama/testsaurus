import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import TopBar from './TopBar';

const { mockUseUser, mockOpenModal } = vi.hoisted(() => ({
  mockUseUser: vi.fn(),
  mockOpenModal: vi.fn(),
}));

vi.mock('@auth0/nextjs-auth0/client', () => ({
  useUser: () => mockUseUser(),
}));

vi.mock('@/store', () => ({
  useAppStore: () => ({ openModal: mockOpenModal }),
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, 'data-testid': testId, title, variant, size, className }: any) => (
    <button onClick={onClick} data-testid={testId} title={title} className={className}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/ui/DarkModeToggle', () => ({
  default: () => <button data-testid="dark-mode-toggle">Dark Mode</button>,
}));

vi.mock('next/link', () => ({
  default: ({ children, href, className, onClick }: any) => (
    <a href={href} className={className} onClick={onClick}>
      {children}
    </a>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockUseUser.mockReturnValue({ user: null, isLoading: false });
});

afterEach(cleanup);

describe('TopBar', () => {
  it('renders search button', () => {
    render(<TopBar />);
    expect(screen.getByText('Search')).toBeTruthy();
  });

  it('renders docs link', () => {
    render(<TopBar />);
    expect(screen.getByText('Docs')).toBeTruthy();
  });

  it('renders dark mode toggle', () => {
    render(<TopBar />);
    expect(screen.getByTestId('dark-mode-toggle')).toBeTruthy();
  });

  it('shows login link when user is not loaded and not loading', () => {
    render(<TopBar />);
    expect(screen.getByText('Login')).toBeTruthy();
  });

  it('opens search modal on search click and keyboard shortcut', () => {
    render(<TopBar />);
    fireEvent.click(screen.getByText('Search'));
    expect(mockOpenModal).toHaveBeenCalledWith('search');

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(mockOpenModal).toHaveBeenCalledWith('search');
  });

  it('shows loading pulse when auth is loading', () => {
    mockUseUser.mockReturnValue({ user: null, isLoading: true });
    const { container } = render(<TopBar />);
    expect(container.querySelector('.animate-pulse')).toBeTruthy();
  });

  it('renders user menu and opens settings link', () => {
    mockUseUser.mockReturnValue({
      user: { name: 'Jane Doe', email: 'jane@example.com', picture: null },
      isLoading: false,
    });
    render(<TopBar />);

    fireEvent.click(screen.getByLabelText('User menu'));
    expect(screen.getByText('Settings')).toBeTruthy();
    expect(screen.getByText('Logout')).toBeTruthy();
  });
});
