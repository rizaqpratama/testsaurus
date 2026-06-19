import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import EmbeddedScenarioDetailPage from './page';

const {
  mockRouterPush,
  mockRouterRefresh,
  mockGet,
  mockListEmbedded,
  mockDelete,
} = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
  mockRouterRefresh: vi.fn(),
  mockGet: vi.fn(),
  mockListEmbedded: vi.fn(),
  mockDelete: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockRouterPush, refresh: mockRouterRefresh }),
  useParams: () => ({ projectId: '1', id: '5' }),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    get: (...args: unknown[]) => mockGet(...args),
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
  default: ({ label, color }: any) => <span style={{ color }}>{label}</span>,
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, title, description, onConfirm, onCancel, loading }: any) =>
    open ? (
      <div data-testid="confirm-dialog">
        <h3>{title}</h3>
        {description && <p>{description}</p>}
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onConfirm} disabled={loading}>Delete</button>
      </div>
    ) : null,
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: any) => <a href={href}>{children}</a>,
}));

function makeScenario(overrides: Partial<{
  id: number; refId: string; title: string; content: string;
  status: string; priority: string; metadata: any[]; tags: any[];
  createdAt: string; updatedAt: string;
}> = {}) {
  return {
    id: 5,
    refId: 'ES-005',
    title: 'Login Flow',
    content: 'Given a user exists\nWhen they log in\nThen they see the dashboard',
    status: 'active',
    priority: 'high',
    metadata: [],
    tags: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-02T00:00:00Z',
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue({ data: makeScenario() });
  mockListEmbedded.mockResolvedValue({ data: [] });
  mockDelete.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe('EmbeddedScenarioDetailPage', () => {
  describe('loading state', () => {
    it('shows spinner while loading', () => {
      mockGet.mockReturnValue(new Promise(() => {}));
      render(<EmbeddedScenarioDetailPage />);
      expect(screen.getByTestId('spinner')).toBeTruthy();
    });
  });

  describe('scenario detail', () => {
    it('renders scenario title', async () => {
      render(<EmbeddedScenarioDetailPage />);
      expect(await screen.findByRole('heading', { name: 'Login Flow' })).toBeTruthy();
    });

    it('renders refId badge', async () => {
      render(<EmbeddedScenarioDetailPage />);
      expect(await screen.findByText('ES-005')).toBeTruthy();
    });

    it('renders status badge', async () => {
      render(<EmbeddedScenarioDetailPage />);
      expect(await screen.findByText('active')).toBeTruthy();
    });

    it('renders priority badge', async () => {
      render(<EmbeddedScenarioDetailPage />);
      expect(await screen.findByText('high')).toBeTruthy();
    });

    it('renders reusable indicator', async () => {
      render(<EmbeddedScenarioDetailPage />);
      expect(await screen.findByText('Reusable')).toBeTruthy();
    });

    it('renders steps', async () => {
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      expect(screen.getByText('a user exists')).toBeTruthy();
      expect(screen.getByText('they log in')).toBeTruthy();
      expect(screen.getByText('they see the dashboard')).toBeTruthy();
    });

    it('renders no steps message when content is empty', async () => {
      mockGet.mockResolvedValue({ data: makeScenario({ content: '' }) });
      render(<EmbeddedScenarioDetailPage />);
      expect(await screen.findByText('No steps yet - click Edit to add Gherkin steps')).toBeTruthy();
    });

    it('renders breadcrumb navigation', async () => {
      render(<EmbeddedScenarioDetailPage />);
      expect(await screen.findByText('Back to Embedded Scenarios')).toBeTruthy();
    });
  });

  describe('call syntax', () => {
    it('displays call syntax with scenario title', async () => {
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      expect(screen.getByText(/When call\("Login Flow"\)/)).toBeTruthy();
    });
  });

  describe('metadata', () => {
    it('renders metadata table when metadata exists', async () => {
      mockGet.mockResolvedValue({
        data: makeScenario({
          metadata: [{ id: 1, key: 'author', value: 'QA Team' }],
        }),
      });
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      expect(screen.getByText('Metadata')).toBeTruthy();
      expect(screen.getByText('author')).toBeTruthy();
      expect(screen.getByText('QA Team')).toBeTruthy();
    });

    it('does not render metadata section when empty', async () => {
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      expect(screen.queryByText('Metadata')).toBeNull();
    });
  });

  describe('tags', () => {
    it('renders tags when present', async () => {
      mockGet.mockResolvedValue({
        data: makeScenario({
          tags: [{ id: 1, name: 'smoke', color: '#10b981' }],
        }),
      });
      render(<EmbeddedScenarioDetailPage />);
      expect(await screen.findByText('smoke')).toBeTruthy();
    });
  });

  describe('navigation', () => {
    it('has edit link pointing to edit page', async () => {
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      const editLink = screen.getByRole('link', { name: /edit/i });
      expect(editLink.getAttribute('href')).toBe('/projects/1/embedded-scenarios/5/edit');
    });

    it('navigates back when breadcrumb is clicked', async () => {
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      fireEvent.click(screen.getByText('Back to Embedded Scenarios'));
      expect(mockRouterPush).toHaveBeenCalledWith('/projects/1/embedded-scenarios');
    });
  });

  describe('delete', () => {
    it('opens confirm dialog when delete is clicked', async () => {
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      expect(screen.getByTestId('confirm-dialog')).toBeTruthy();
      expect(screen.getByText('Delete Embedded Scenario')).toBeTruthy();
    });

    it('deletes scenario and navigates to list on confirm', async () => {
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]);

      await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(5));
      await waitFor(() => expect(mockRouterPush).toHaveBeenCalledWith('/projects/1/embedded-scenarios'));
      expect(mockRouterRefresh).toHaveBeenCalled();
    });

    it('closes dialog on cancel', async () => {
      render(<EmbeddedScenarioDetailPage />);
      await screen.findByRole('heading', { name: 'Login Flow' });
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      fireEvent.click(screen.getByText('Cancel'));
      expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    });
  });
});
