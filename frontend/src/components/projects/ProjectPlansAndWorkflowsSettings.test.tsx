import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ProjectPlansAndWorkflowsSettings from './ProjectPlansAndWorkflowsSettings';

const {
  mockListSuites,
  mockListWorkflows,
  mockListBambooPlans,
  mockCreateWorkflow,
  mockUpdateWorkflow,
  mockDeleteWorkflow,
  mockCreateBambooPlan,
  mockUpdateBambooPlan,
  mockDeleteBambooPlan,
} = vi.hoisted(() => ({
  mockListSuites: vi.fn(),
  mockListWorkflows: vi.fn(),
  mockListBambooPlans: vi.fn(),
  mockCreateWorkflow: vi.fn(),
  mockUpdateWorkflow: vi.fn(),
  mockDeleteWorkflow: vi.fn(),
  mockCreateBambooPlan: vi.fn(),
  mockUpdateBambooPlan: vi.fn(),
  mockDeleteBambooPlan: vi.fn(),
}));

vi.mock('@/lib/api/test-suites', () => ({
  testSuitesApi: {
    list: (...args: any[]) => mockListSuites(...args),
  },
}));

vi.mock('@/lib/api/test-suite-plans', () => ({
  testSuitePlansApi: {
    listWorkflows: (...args: any[]) => mockListWorkflows(...args),
    listBambooPlans: (...args: any[]) => mockListBambooPlans(...args),
    createWorkflow: (...args: any[]) => mockCreateWorkflow(...args),
    updateWorkflow: (...args: any[]) => mockUpdateWorkflow(...args),
    deleteWorkflow: (...args: any[]) => mockDeleteWorkflow(...args),
    createBambooPlan: (...args: any[]) => mockCreateBambooPlan(...args),
    updateBambooPlan: (...args: any[]) => mockUpdateBambooPlan(...args),
    deleteBambooPlan: (...args: any[]) => mockDeleteBambooPlan(...args),
  },
}));

vi.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => <div>{children}</div>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockListSuites.mockResolvedValue({
    data: [{ id: 10, name: 'Core Suite', isDefault: true, description: 'Core coverage' }],
  });
  mockListWorkflows.mockResolvedValue({
    data: [{ id: 7, name: 'CI', workflowFile: '.github/workflows/ci.yml', isDefault: true }],
  });
  mockListBambooPlans.mockResolvedValue({
    data: [{ id: 8, name: 'Regression', planKey: 'WEB-REG', isDefault: true }],
  });
  mockCreateWorkflow.mockResolvedValue({});
  mockUpdateWorkflow.mockResolvedValue({});
  mockDeleteWorkflow.mockResolvedValue({});
  mockCreateBambooPlan.mockResolvedValue({});
  mockUpdateBambooPlan.mockResolvedValue({});
  mockDeleteBambooPlan.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe('ProjectPlansAndWorkflowsSettings', () => {
  it('shows loading copy with the canonical ellipsis', () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('requires confirmation before deleting a workflow', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    const deleteButton = (await screen.findAllByRole('button', { name: 'Delete' }))[0];
    fireEvent.click(deleteButton);

    expect(mockDeleteWorkflow).not.toHaveBeenCalled();
    expect(await screen.findByText('Delete workflow')).toBeTruthy();

    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockDeleteWorkflow).toHaveBeenCalledWith(5, 10, 7));
  });

  it('announces validation feedback with aria-live', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    await screen.findByText('GitHub Workflows');
    fireEvent.click(screen.getByRole('button', { name: 'Add Workflow' }));

    const error = await screen.findByText('Workflow name and file are required.');
    expect(error.closest('[aria-live="polite"]')).toBeTruthy();
  });

  it('uses canonical input styling for editable workflow fields', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    const workflowNameInput = await screen.findByDisplayValue('CI');
    expect(workflowNameInput.getAttribute('class')).toContain('h-[44px]');
    expect(workflowNameInput.getAttribute('class')).toContain('text-[var(--body-md)]');
    expect(workflowNameInput.getAttribute('class')).toContain('focus-visible:ring-3');
  });

  it('renders bamboo plans without plan/build url inputs', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    await screen.findByDisplayValue('Regression');
    expect(screen.queryByPlaceholderText('Plan URL')).toBeNull();
    expect(screen.queryByPlaceholderText('Build URL')).toBeNull();
  });
});
