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

const {
  mockGetProject,
  mockListRepos,
  mockListGithubWorkflows,
} = vi.hoisted(() => ({
  mockGetProject: vi.fn(),
  mockListRepos: vi.fn(),
  mockListGithubWorkflows: vi.fn(),
}));

vi.mock('@/lib/api/projects', () => ({
  projectsApi: {
    get: (...args: any[]) => mockGetProject(...args),
  },
}));

vi.mock('@/lib/api/github', () => ({
  githubApi: {
    listRepos: (...args: any[]) => mockListRepos(...args),
    listWorkflows: (...args: any[]) => mockListGithubWorkflows(...args),
    refresh: vi.fn(),
  },
}));

vi.mock('@/components/ui/Select', () => ({
  Select: ({ children, value, onValueChange, disabled }: any) => (
    <select data-testid="select" value={value} disabled={disabled} onChange={(e) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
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
  mockGetProject.mockResolvedValue({
    data: { id: 5, name: 'Proj', githubRepoOwner: 'my-org' },
  });
  mockListRepos.mockResolvedValue({
    data: [
      { name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: false },
      { name: 'repo-b', fullName: 'my-org/repo-b', owner: 'my-org', private: true },
    ],
  });
  mockListGithubWorkflows.mockResolvedValue({
    data: [
      { id: 1, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' },
    ],
  });
});

afterEach(() => {
  cleanup();
});

/**
 * The repo <Select> renders as soon as the GitHub Workflows section does, but
 * its <option>s only arrive two promise ticks later: projectsApi.get resolves →
 * sets `project` → a second effect calls githubApi.listRepos → sets `repos`.
 *
 * Waiting on findAllByTestId('select') therefore resolves against a select that
 * is still empty, and the option lookup that follows intermittently finds
 * nothing. Wait for a repo option to actually render instead. `findAllByText`
 * (not `findByText`) because each repo appears twice — once in the existing
 * workflow row, once in the "Add workflow" block.
 */
async function findSelectsWithReposLoaded(): Promise<HTMLSelectElement[]> {
  await screen.findAllByText('my-org/repo-a');
  return screen.getAllByTestId('select') as HTMLSelectElement[];
}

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

  it('renders repository options from githubApi.listRepos', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    const selects = await findSelectsWithReposLoaded();
    const repoSelect = selects.find((s) => s.innerHTML.includes('repo-a'));
    expect(repoSelect).toBeTruthy();
    expect((repoSelect as HTMLSelectElement).innerHTML).toContain('my-org/repo-a');
    expect((repoSelect as HTMLSelectElement).innerHTML).toContain('my-org/repo-b');
  });

  it('calls githubApi.listWorkflows when a repository is selected and renders the workflow options', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    const selects = await findSelectsWithReposLoaded();
    const repoSelect = selects.find((s) => s.innerHTML.includes('my-org/repo-a')) as HTMLSelectElement;

    fireEvent.change(repoSelect, { target: { value: 'repo-a' } });

    await waitFor(() => expect(mockListGithubWorkflows).toHaveBeenCalledWith(5, 'repo-a'));

    const updatedSelects = await screen.findAllByTestId('select');
    const workflowSelect = updatedSelects.find((s) => (s as HTMLSelectElement).innerHTML.includes('.github/workflows/ci.yml'));
    expect(workflowSelect).toBeTruthy();
    expect((workflowSelect as HTMLSelectElement).innerHTML).toContain('CI');
  });

  it('shows the no-owner state when project has no githubRepoOwner', async () => {
    mockGetProject.mockResolvedValue({ data: { id: 5, name: 'Proj', githubRepoOwner: null } });
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    expect(await screen.findByText(/Save the GitHub owner above first/i)).toBeTruthy();
  });

  it('shows the API error state with a Retry button when githubApi.listRepos rejects', async () => {
    mockListRepos.mockRejectedValue(new Error('GitHub rejected the PAT. Check its scopes and expiry.'));
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    const error = await screen.findByText(/GitHub rejected the PAT/i);
    expect(error).toBeTruthy();
    const retryButton = screen.getByRole('button', { name: /Retry/i });
    expect(retryButton).toBeTruthy();
  });

  it('falls back to free-text input when no PAT/owner is configured (reposError case)', async () => {
    mockListRepos.mockRejectedValue(new Error('GitHub PAT not configured.'));
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    await screen.findByText(/GitHub PAT not configured/i);

    // The repo name input in the existing workflow row should still be present
    // (free-text fallback because reposError is set, even though githubRepoOwner exists).
    // findAll, not getAll: the workflow rows render on their own promise chain.
    const repoInputs = await screen.findAllByPlaceholderText('repository-name');
    expect(repoInputs.length).toBeGreaterThanOrEqual(1);
  });

  it('Refresh button clears the in-memory cache and re-fetches', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    // Wait for the initial listRepos to have resolved, otherwise clicking Refresh
    // can land while `project` is still null — handleRefreshRepos then skips the
    // fetch and the call count never reaches 2.
    await findSelectsWithReposLoaded();

    const refreshButton = screen.getByRole('button', { name: /Refresh/i });
    fireEvent.click(refreshButton);

    await waitFor(() => expect(mockListRepos).toHaveBeenCalledTimes(2));
  });

  it('workflow-file Select uses free-text fallback when no repo is selected', async () => {
    render(<ProjectPlansAndWorkflowsSettings projectId={5} />);

    // The workflow file inputs should be free-text (placeholder = ".github/workflows/run-tests.yml")
    // when no githubRepoName is set. findAll waits for the workflow rows to render;
    // findAllByTestId('select') would resolve earlier, against the suite select.
    const workflowFileInputs = await screen.findAllByPlaceholderText('.github/workflows/run-tests.yml');
    expect(workflowFileInputs.length).toBeGreaterThanOrEqual(1);
  });
});
