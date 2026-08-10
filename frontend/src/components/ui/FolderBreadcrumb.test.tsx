import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import FolderBreadcrumb from './FolderBreadcrumb';

const { mockUseFolderPath } = vi.hoisted(() => ({ mockUseFolderPath: vi.fn() }));

vi.mock('@/hooks/useFolderPath', () => ({
  useFolderPath: (...args: unknown[]) => mockUseFolderPath(...args),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

afterEach(cleanup);

const setPath = (path: { id: number; name: string }[], loading = false) =>
  mockUseFolderPath.mockReturnValue({ path, loading });

describe('FolderBreadcrumb', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setPath([]);
  });

  it('links every ancestor and leaves the current item unlinked', () => {
    setPath([
      { id: 1, name: 'Checkout' },
      { id: 2, name: 'Payments' },
    ]);
    render(<FolderBreadcrumb projectId={7} folderId={2} currentLabel="Refunds" />);

    expect(screen.getByRole('link', { name: 'Test Cases' }).getAttribute('href')).toBe(
      '/projects/7/test-cases',
    );
    expect(screen.getByRole('link', { name: 'Checkout' }).getAttribute('href')).toBe(
      '/projects/7/folders/1',
    );
    expect(screen.getByRole('link', { name: 'Payments' }).getAttribute('href')).toBe(
      '/projects/7/folders/2',
    );
    expect(screen.queryByRole('link', { name: 'Refunds' })).toBeNull();
    expect(screen.getByText('Refunds').getAttribute('aria-current')).toBe('page');
  });

  it('renders just root and the current item at the project root', () => {
    setPath([]);
    render(<FolderBreadcrumb projectId={7} folderId={null} currentLabel="Orphan case" />);

    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('Orphan case')).toBeTruthy();
  });

  it('collapses the middle of a deep trail and expands it on click', () => {
    setPath([
      { id: 1, name: 'A' },
      { id: 2, name: 'B' },
      { id: 3, name: 'C' },
      { id: 4, name: 'D' },
    ]);
    render(<FolderBreadcrumb projectId={7} folderId={4} currentLabel="TC-142" />);

    expect(screen.queryByRole('link', { name: 'A' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'B' })).toBeNull();
    expect(screen.getByRole('link', { name: 'C' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'D' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Show 2 hidden folders' }));

    expect(screen.getByRole('link', { name: 'A' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'B' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /hidden folders/ })).toBeNull();
  });

  it('does not collapse when only one crumb would be hidden', () => {
    setPath([
      { id: 1, name: 'A' },
      { id: 2, name: 'B' },
      { id: 3, name: 'C' },
    ]);
    render(<FolderBreadcrumb projectId={7} folderId={3} currentLabel="TC-9" />);

    expect(screen.queryByRole('button', { name: /hidden folders/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'A' })).toBeTruthy();
  });

  it('renders the trailing slot', () => {
    setPath([{ id: 1, name: 'Checkout' }]);
    render(
      <FolderBreadcrumb
        projectId={7}
        folderId={1}
        currentLabel="TC-1"
        rightSlot={<button>Split</button>}
      />,
    );

    expect(screen.getByRole('button', { name: 'Split' })).toBeTruthy();
  });
});
