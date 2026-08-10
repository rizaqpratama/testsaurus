import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import * as testCasesApi from '@/lib/api/test-cases';
import * as tagsApi from '@/lib/api/tags';
import EmbeddedScenarioForm from './EmbeddedScenarioForm';
import type { TestCase } from '@/types';

const {
  mockTestCasesListByProject,
  mockTestCasesGetSteps,
  mockTestCasesListEmbedded,
  mockTestCasesCreateEmbedded,
  mockTestCasesUpdate,
  mockTagsListByProject,
} = vi.hoisted(() => ({
  mockTestCasesListByProject: vi.fn(),
  mockTestCasesGetSteps: vi.fn(),
  mockTestCasesListEmbedded: vi.fn(),
  mockTestCasesCreateEmbedded: vi.fn(),
  mockTestCasesUpdate: vi.fn(),
  mockTagsListByProject: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    listByProject: mockTestCasesListByProject,
    getSteps: mockTestCasesGetSteps,
    listEmbedded: mockTestCasesListEmbedded,
    createEmbedded: mockTestCasesCreateEmbedded,
    update: mockTestCasesUpdate,
  },
}));

vi.mock('@/lib/api/tags', () => ({
  tagsApi: {
    listByProject: mockTagsListByProject,
    create: vi.fn().mockResolvedValue({ data: { id: 1, name: 'new-tag', color: '#6366f1' } }),
  },
}));

const mockRouter = { push: vi.fn(), back: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => mockRouter }));

vi.mock('@/components/editor/GherkinEditor', () => ({
  default: ({ value, onChange, height }: any) => (
    <textarea data-testid="gherkin-editor" value={value} onChange={(e: any) => onChange(e.target.value)} style={{ height }} />
  ),
}));

vi.mock('@/components/ui/Input', () => ({
  default: ({ label, ...props }: any) => (
    <div>
      {label && <label>{label}</label>}
      <input data-testid={`input-${label?.toLowerCase().replace(/\s+/g, '-')}`} name={label?.toLowerCase()} {...props} />
    </div>
  ),
}));

vi.mock('@/components/ui/Select', () => ({
  default: ({ label, ...props }: any) => (
    <div>
      {label && <label>{label}</label>}
      <select data-testid={`select-${label?.toLowerCase().replace(/\s+/g, '-')}`} name={label?.toLowerCase()} {...props}>
        {props.children}
      </select>
    </div>
  ),
}));

vi.mock('@/components/ui/TagSelector', () => ({
  default: () => <div data-testid="tag-selector" />,
}));

vi.mock('@/components/test-cases/MetadataEditor', () => ({
  default: () => <div data-testid="metadata-editor" />,
}));

describe('EmbeddedScenarioForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTestCasesListByProject.mockResolvedValue({ data: [] });
    mockTestCasesGetSteps.mockResolvedValue({ data: ['Given a user exists'] });
    mockTestCasesListEmbedded.mockResolvedValue({ data: [] });
    mockTestCasesCreateEmbedded.mockResolvedValue({ data: { id: 1 } });
    mockTestCasesUpdate.mockResolvedValue({ data: { id: 1 } });
    mockTagsListByProject.mockResolvedValue({ data: [] });
  });

  afterEach(cleanup);

  const projectId = 1;

  describe('initialization', () => {
    it('calls API endpoints on mount', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      expect(mockTestCasesGetSteps).toHaveBeenCalledWith(projectId);
      expect(mockTestCasesListEmbedded).toHaveBeenCalledWith(projectId);
      expect(mockTagsListByProject).toHaveBeenCalledWith(projectId);
    });
  });

  describe('create mode', () => {
    it('renders form fields in create mode', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      expect(screen.getByTestId('input-title')).toBeTruthy();
      expect(screen.getByTestId('select-status')).toBeTruthy();
      expect(screen.getByTestId('select-priority')).toBeTruthy();
      expect(screen.getByRole('button', { name: /create scenario/i })).toBeTruthy();
    });

    it('renders cancel and submit buttons', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      expect(screen.getByRole('button', { name: /cancel/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /create scenario/i })).toBeTruthy();
    });
  });

  describe('form interactions', () => {
    it('shows validation error when submitting empty title', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /create scenario/i }));
      });
      expect(await screen.findByText('Title is required')).toBeTruthy();
    });

    it('does not call createEmbedded when title is empty', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /create scenario/i }));
      });
      await waitFor(() => expect(screen.getByText('Title is required')).toBeTruthy());
      expect(mockTestCasesCreateEmbedded).not.toHaveBeenCalled();
    });

    it('creates embedded scenario and navigates on valid submit', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      const titleInput = screen.getByTestId('input-title');
      await act(async () => {
        fireEvent.change(titleInput, { target: { value: 'Login Flow' } });
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /create scenario/i }));
      });

      await waitFor(() => expect(mockRouter.push).toHaveBeenCalled());
      expect(mockTestCasesCreateEmbedded).toHaveBeenCalledWith(projectId, expect.objectContaining({
        title: 'Login Flow',
        status: 'draft',
        priority: 'medium',
      }));
      expect(mockRouter.push).toHaveBeenCalledWith('/projects/1/embedded-scenarios/1');
      expect(mockRouter.refresh).toHaveBeenCalled();
    });
  });

  describe('edit mode', () => {
    const existingScenario: TestCase = {
      id: 5,
      refId: 'ES-005',
      title: 'Existing Scenario',
      content: 'Given a user',
      status: 'active',
      priority: 'high',
      automationTestCoverage: 'manual',
      folderId: 1,
      projectId: 1,
      isEmbedded: true,
      sequence: 1,
      metadata: [],
      tags: [],
      createdAt: '',
      updatedAt: '',
    };

    it('renders form prefilled with existing scenario data', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} scenario={existingScenario} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      expect((screen.getByTestId('input-title') as HTMLInputElement).value).toBe('Existing Scenario');
      expect(screen.getByRole('button', { name: /update scenario/i })).toBeTruthy();
    });

    it('updates scenario and navigates on submit', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} scenario={existingScenario} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /update scenario/i }));
      });

      await waitFor(() => expect(mockRouter.push).toHaveBeenCalled());
      expect(mockTestCasesUpdate).toHaveBeenCalledWith(5, expect.objectContaining({
        title: 'Existing Scenario',
        status: 'active',
        priority: 'high',
      }));
      expect(mockRouter.push).toHaveBeenCalledWith('/projects/1/embedded-scenarios/5');
    });
  });

  describe('call hint display', () => {
    it('shows call hint when title is set', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      const titleInput = screen.getByTestId('input-title');
      await act(async () => {
        fireEvent.change(titleInput, { target: { value: 'Checkout' } });
      });
      expect(screen.getByText(/Call this scenario with:/)).toBeTruthy();
      expect(screen.getByText(/call.*Checkout/)).toBeTruthy();
    });

    it('does not show call hint when title is empty', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      expect(screen.queryByText(/Call this scenario with:/)).toBeNull();
    });
  });

  describe('error handling', () => {
    it('displays error message on create failure', async () => {
      mockTestCasesCreateEmbedded.mockRejectedValue(new Error('Server error'));
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      const titleInput = screen.getByTestId('input-title');
      await act(async () => {
        fireEvent.change(titleInput, { target: { value: 'Test' } });
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /create scenario/i }));
      });

      expect(await screen.findByText('Server error')).toBeTruthy();
    });

    it('displays error message on update failure', async () => {
      mockTestCasesUpdate.mockRejectedValue(new Error('Update failed'));
      const existingScenario: TestCase = {
        id: 5,
        refId: 'ES-005',
        title: 'Existing Scenario',
        content: 'Given a user',
        status: 'active',
        priority: 'high',
        automationTestCoverage: 'manual',
        folderId: 1,
        projectId: 1,
        isEmbedded: true,
      sequence: 1,
        metadata: [],
        tags: [],
        createdAt: '',
        updatedAt: '',
      };
      render(<EmbeddedScenarioForm projectId={projectId} scenario={existingScenario} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /update scenario/i }));
      });

      expect(await screen.findByText('Update failed')).toBeTruthy();
    });
  });

  describe('cancel button', () => {
    it('navigates back on cancel click', async () => {
      render(<EmbeddedScenarioForm projectId={projectId} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
      });
      expect(mockRouter.back).toHaveBeenCalled();
    });
  });
});
