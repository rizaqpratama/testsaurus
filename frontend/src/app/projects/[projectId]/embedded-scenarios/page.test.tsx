import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import EmbeddedScenariosPage from './page';

const {
  mockRouterPush,
  mockListEmbedded,
  mockDelete,
} = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
  mockListEmbedded: vi.fn(),
  mockDelete: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockRouterPush }),
  useParams: () => ({ projectId: '1' }),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    listEmbedded: (...args: unknown[]) => mockListEmbedded(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: () => <div data-testid="spinner">Loading...</div>,
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, variant, size }: any) => (
    <button onClick={onClick} data-variant={variant} data-size={size}>{children}</button>
  ),
}));

vi.mock('@/components/ui/Badge', () => ({
  Badge: ({ children, variant }: any) => <span data-variant={variant}>{children}</span>,
}));

vi.mock('@/components/test-cases/DeleteTestCasesDialog', () => ({
  default: ({ target, onClose, onDeleted }: any) =>
    target ? (
      <div data-testid="delete-dialog" data-target={JSON.stringify(target)}>
        <button onClick={onClose}>Cancel</button>
        <button onClick={() => onDeleted({ count: 1 })}>Confirm delete</button>
      </div>
    ) : null,
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: any) => <a href={href}>{children}</a>,
}));

function makeScenario(overrides: Partial<{ id: number; refId: string; title: string; content: string; status: string; priority: string }> = {}) {
  return {
    id: 1,
    refId: 'ES-001',
    title: 'Login Flow',
    content: 'Given a user exists\nWhen they log in\nThen they see the dashboard',
    status: 'active',
    priority: 'medium',
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockListEmbedded.mockResolvedValue({ data: [makeScenario()] });
  mockDelete.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe('EmbeddedScenariosPage', () => {
  describe('loading state', () => {
    it('shows spinner while loading', () => {
      mockListEmbedded.mockReturnValue(new Promise(() => {}));
      render(<EmbeddedScenariosPage />);
      expect(screen.getByTestId('spinner')).toBeTruthy();
    });
  });

  describe('empty state', () => {
    it('shows empty message when no scenarios exist', async () => {
      mockListEmbedded.mockResolvedValue({ data: [] });
      render(<EmbeddedScenariosPage />);
      expect(await screen.findByText('No embedded scenarios yet')).toBeTruthy();
    });
  });

  describe('scenario list', () => {
    it('renders scenario title and refId', async () => {
      render(<EmbeddedScenariosPage />);
      expect(await screen.findByText('Login Flow')).toBeTruthy();
      expect(screen.getByText('ES-001')).toBeTruthy();
    });

    it('renders status and priority badges', async () => {
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');
      expect(screen.getByText('active')).toBeTruthy();
      expect(screen.getByText('medium')).toBeTruthy();
    });

    it('renders step count', async () => {
      render(<EmbeddedScenariosPage />);
      expect(await screen.findByText('3 steps')).toBeTruthy();
    });

    it('renders singular step text for one step', async () => {
      mockListEmbedded.mockResolvedValue({
        data: [makeScenario({ content: 'Given a user' })],
      });
      render(<EmbeddedScenariosPage />);
      expect(await screen.findByText('1 step')).toBeTruthy();
    });

    it('navigates to detail page on row click', async () => {
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');
      fireEvent.click(screen.getByText('Login Flow').closest('[class*="cursor-pointer"]')!);
      expect(mockRouterPush).toHaveBeenCalledWith('/projects/1/embedded-scenarios/1');
    });
  });

  describe('search', () => {
    it('filters scenarios by title', async () => {
      mockListEmbedded.mockResolvedValue({
        data: [
          makeScenario({ id: 1, title: 'Login Flow' }),
          makeScenario({ id: 2, refId: 'ES-002', title: 'Checkout Flow' }),
        ],
      });
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');

      const searchInput = screen.getByPlaceholderText('Search by name…');
      fireEvent.change(searchInput, { target: { value: 'Checkout' } });

      expect(screen.getByText('Checkout Flow')).toBeTruthy();
      expect(screen.queryByText('Login Flow')).toBeNull();
    });

    it('shows no results message when search has no matches', async () => {
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');

      const searchInput = screen.getByPlaceholderText('Search by name…');
      fireEvent.change(searchInput, { target: { value: 'nonexistent' } });

      expect(screen.getByText('No results')).toBeTruthy();
    });

    it('clears search when X button is clicked', async () => {
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');

      const searchInput = screen.getByPlaceholderText('Search by name…');
      fireEvent.change(searchInput, { target: { value: 'test' } });

      const clearButton = screen.getByRole('button', { name: '' });
      fireEvent.click(clearButton);

      expect((searchInput as HTMLInputElement).value).toBe('');
    });

    it('does not show search when scenarios list is empty', async () => {
      mockListEmbedded.mockResolvedValue({ data: [] });
      render(<EmbeddedScenariosPage />);
      await screen.findByText('No embedded scenarios yet');
      expect(screen.queryByPlaceholderText('Search by name…')).toBeNull();
    });
  });

  describe('delete', () => {
    it('opens confirm dialog when delete button is clicked', async () => {
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');

      const deleteBtn = screen.getByTitle('Delete');
      fireEvent.click(deleteBtn);

      expect(JSON.parse(screen.getByTestId('delete-dialog').dataset.target!)).toEqual({ kind: 'cases', ids: [1] });
    });

    it('deletes scenario and removes from list on confirm', async () => {
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');

      fireEvent.click(screen.getByTitle('Delete'));
      fireEvent.click(screen.getByText('Confirm delete'));

      // The dialog owns the API call; the page only drops the row once it reports success.
      await waitFor(() => expect(screen.queryByText('Login Flow')).toBeNull());
      expect(mockDelete).not.toHaveBeenCalled();
    });

    it('closes dialog on cancel', async () => {
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');

      fireEvent.click(screen.getByTitle('Delete'));
      fireEvent.click(screen.getByText('Cancel'));

      expect(screen.queryByTestId('delete-dialog')).toBeNull();
    });
  });

  describe('new scenario link', () => {
    it('renders link to new embedded scenario page', async () => {
      render(<EmbeddedScenariosPage />);
      await screen.findByText('Login Flow');
      const link = screen.getByRole('link', { name: /new embedded scenario/i });
      expect(link.getAttribute('href')).toBe('/projects/1/embedded-scenarios/new');
    });
  });
});
