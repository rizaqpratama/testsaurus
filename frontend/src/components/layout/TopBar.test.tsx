import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import TopBar from './TopBar';

vi.mock('@auth0/nextjs-auth0/client', () => ({
  useUser: () => ({ user: null, isLoading: false }),
}));

vi.mock('@/store', () => ({
  useAppStore: () => ({ openModal: vi.fn() }),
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
    vi.doMock('@auth0/nextjs-auth0/client', () => ({
      useUser: () => ({ user: null, isLoading: false }),
    }));
    render(<TopBar />);
    expect(screen.getByText('Login')).toBeTruthy();
  });
});