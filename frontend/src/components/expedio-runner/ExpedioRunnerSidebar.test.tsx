import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import ExpedioRunnerSidebar from './ExpedioRunnerSidebar';

vi.mock('@/hooks/useExpedioJobStatus', () => ({
  useExpedioJobStatus: () => ({
    phases: [],
    isLoading: false,
    isConnected: true,
    error: null,
  }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href, className }: any) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/1/expedio-runner/BUILD-1',
}));

afterEach(cleanup);

describe('ExpedioRunnerSidebar', () => {
  it('renders the Expedio Runner header', () => {
    render(<ExpedioRunnerSidebar buildKey="BUILD-1" projectId={1} />);
    expect(screen.getByText('Expedio Runner')).toBeTruthy();
  });

  it('renders the build key', () => {
    render(<ExpedioRunnerSidebar buildKey="BUILD-1" projectId={1} />);
    expect(screen.getByText('BUILD-1')).toBeTruthy();
  });

  it('renders search input', () => {
    render(<ExpedioRunnerSidebar buildKey="BUILD-1" projectId={1} />);
    expect(screen.getByPlaceholderText('Search jobs')).toBeTruthy();
  });

  it('renders "No jobs yet" when no phases', () => {
    render(<ExpedioRunnerSidebar buildKey="BUILD-1" projectId={1} />);
    expect(screen.getByText('No jobs yet')).toBeTruthy();
  });

  it('collapses when collapse button is clicked', () => {
    render(<ExpedioRunnerSidebar buildKey="BUILD-1" projectId={1} />);
    const collapseBtn = screen.getByTitle('Collapse sidebar');
    fireEvent.click(collapseBtn);
    expect(screen.getByTitle('Expand sidebar')).toBeTruthy();
  });

  it('shows expand button when collapsed', () => {
    render(<ExpedioRunnerSidebar buildKey="BUILD-1" projectId={1} />);
    const collapseBtn = screen.getByTitle('Collapse sidebar');
    fireEvent.click(collapseBtn);
    expect(screen.getByTitle('Expand sidebar')).toBeTruthy();
  });

  it('expands when expand button is clicked', () => {
    render(<ExpedioRunnerSidebar buildKey="BUILD-1" projectId={1} />);
    const collapseBtn = screen.getByTitle('Collapse sidebar');
    fireEvent.click(collapseBtn);
    const expandBtn = screen.getByTitle('Expand sidebar');
    fireEvent.click(expandBtn);
    expect(screen.getByText('Expedio Runner')).toBeTruthy();
  });

  it('shows "No jobs match your search" when search has no results', () => {
    render(<ExpedioRunnerSidebar buildKey="BUILD-1" projectId={1} />);
    const searchInput = screen.getByPlaceholderText('Search jobs');
    fireEvent.change(searchInput, { target: { value: 'nonexistent' } });
    expect(screen.getByText('No jobs match your search')).toBeTruthy();
  });
});