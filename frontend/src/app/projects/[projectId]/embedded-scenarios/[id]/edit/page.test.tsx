import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import EditEmbeddedScenarioPage from './page';

const { mockGet } = vi.hoisted(() => ({
  mockGet: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ projectId: '1', id: '5' }),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    get: (...args: unknown[]) => mockGet(...args),
  },
}));

vi.mock('@/components/embedded-scenarios/EmbeddedScenarioForm', () => ({
  default: ({ projectId, scenario }: any) => (
    <div data-testid="embedded-scenario-form">
      Form for project {projectId} - {scenario?.title}
    </div>
  ),
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: () => <div data-testid="spinner">Loading...</div>,
}));

function makeScenario(overrides: Partial<{ id: number; title: string }> = {}) {
  return {
    id: 5,
    title: 'Login Flow',
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue({ data: makeScenario() });
});

afterEach(() => {
  cleanup();
});

describe('EditEmbeddedScenarioPage', () => {
  it('shows spinner while loading', () => {
    mockGet.mockReturnValue(new Promise(() => {}));
    render(<EditEmbeddedScenarioPage />);
    expect(screen.getByTestId('spinner')).toBeTruthy();
  });

  it('renders page title with scenario title', async () => {
    render(<EditEmbeddedScenarioPage />);
    expect(await screen.findByText('Edit Embedded Scenario')).toBeTruthy();
    expect(screen.getByText('Login Flow')).toBeTruthy();
  });

  it('renders EmbeddedScenarioForm with scenario data', async () => {
    render(<EditEmbeddedScenarioPage />);
    await waitFor(() => expect(screen.getByTestId('embedded-scenario-form')).toBeTruthy());
    expect(screen.getByTestId('embedded-scenario-form').textContent).toContain('Login Flow');
  });

  it('calls testCasesApi.get with scenario id', async () => {
    render(<EditEmbeddedScenarioPage />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith(5));
  });
});
