import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestRunForm from './TestRunForm';

const { mockPush, mockCreate, mockListWorkflows, mockListBambooPlans } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockCreate: vi.fn(),
  mockListWorkflows: vi.fn(),
  mockListBambooPlans: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: { create: mockCreate },
}));

vi.mock('@/lib/api/test-suite-plans', () => ({
  testSuitePlansApi: {
    listWorkflows: mockListWorkflows,
    listBambooPlans: mockListBambooPlans,
  },
}));

vi.mock('@/components/test-runs/TestCaseSelector', () => ({
  default: ({ onChange }: any) => (
    <button type="button" data-testid="selector-add" onClick={() => onChange([101, 102])}>select test cases</button>
  ),
}));

vi.mock('@/components/ui/Select', () => ({
  Select: ({ value, onValueChange, children }: any) => <div data-value={value}>{children}</div>,
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ value, children }: any) => <button type="button" onClick={() => {}} data-value={value}>{children}</button>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockCreate.mockResolvedValue({ data: { id: 900 } });
  mockListWorkflows.mockResolvedValue({ data: [{ id: 7, name: 'CI', workflowFile: 'ci.yml', isDefault: true }] });
  mockListBambooPlans.mockResolvedValue({ data: [{ id: 8, name: 'Plan', planKey: 'P-1', isDefault: true }] });
});

afterEach(cleanup);

const baseProps = {
  projectId: 5,
  folders: [{ id: 1, name: 'Auth', testSuiteId: 10 }],
  testCases: [{ id: 101, title: 'Login', folderId: 1 }, { id: 102, title: 'Logout', folderId: 1 }],
  testSuites: [{ id: 10, name: 'Suite A', isDefault: true }],
} as any;

describe('TestRunForm', () => {
  it('blocks submit on explicit scope with no selected cases', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Run 1' } });
    fireEvent.click(screen.getByTestId('test-run-form-submit'));
    await waitFor(() => expect(screen.getByText('Please select at least one test case.')).toBeTruthy());
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('submits manual run and routes to detail page', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Run 1' } });
    fireEvent.click(screen.getByTestId('selector-add'));
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      name: 'Run 1',
      executionMode: 'manual',
      testCaseIds: [101, 102],
      scope: 'subset',
    }));
    expect(mockPush).toHaveBeenCalledWith('/projects/5/test-runs/900');
  });

  it('cancel routes to list page', () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.click(screen.getByTestId('test-run-form-cancel'));
    expect(mockPush).toHaveBeenCalledWith('/projects/5/test-runs');
  });

  it('shows bamboo automation fields when switched to automated bamboo mode', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });
    fireEvent.click(screen.getByDisplayValue('automated'));
    fireEvent.click(screen.getByDisplayValue('bamboo'));
    expect(await screen.findByText('Bamboo Plan URL:')).toBeTruthy();
    expect(screen.getByText('Bamboo Build URL:')).toBeTruthy();
  });

  it('shows plans and workflows settings link in automated github mode', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.click(screen.getByDisplayValue('automated'));

    const link = await screen.findByRole('link', { name: 'Configure GitHub workflows' });
    expect(link.getAttribute('href')).toBe('/projects/5/settings/plans-workflows');
  });

  it('defaults automated github runs to the master branch', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });
    fireEvent.click(screen.getByDisplayValue('automated'));

    expect(await screen.findByDisplayValue('master')).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByTestId('test-run-form-next'));
    fireEvent.click(screen.getByDisplayValue('full'));
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      executionMode: 'automated',
      branch: 'master',
    }));
  });

  it('shows plans and workflows settings link in automated bamboo mode', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.click(screen.getByDisplayValue('automated'));
    fireEvent.click(screen.getByDisplayValue('bamboo'));

    const link = await screen.findByRole('link', { name: 'Configure Bamboo plans' });
    expect(link.getAttribute('href')).toBe('/projects/5/settings/plans-workflows');
  });

  it('explains why submit is blocked when the suite has no github workflow', async () => {
    mockListWorkflows.mockResolvedValueOnce({ data: [] });
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });
    fireEvent.click(screen.getByTestId('selector-add'));
    fireEvent.click(screen.getByDisplayValue('automated'));

    const reason = await screen.findByTestId('test-run-form-blocked-reason');
    expect(reason.textContent).toContain('no GitHub workflow configured');
    expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(true);
  });

  it('explains why submit is blocked when the suite has no bamboo plan', async () => {
    mockListBambooPlans.mockResolvedValueOnce({ data: [] });
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });
    fireEvent.click(screen.getByTestId('selector-add'));
    fireEvent.click(screen.getByDisplayValue('automated'));
    fireEvent.click(screen.getByDisplayValue('bamboo'));

    const reason = await screen.findByTestId('test-run-form-blocked-reason');
    expect(reason.textContent).toContain('no Bamboo plan configured');
    expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(true);
  });

  it('moves automated runs from details to test-case selection', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });
    fireEvent.click(screen.getByDisplayValue('automated'));

    await waitFor(() =>
      expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(false),
    );
    expect(screen.queryByTestId('selector-add')).toBeNull();
    expect(screen.queryByTestId('test-run-form-blocked-reason')).toBeNull();

    fireEvent.click(screen.getByTestId('test-run-form-next'));

    expect(screen.getByText('Choose test cases')).toBeTruthy();
    expect(screen.getByTestId('selector-add')).toBeTruthy();
    expect((screen.getByTestId('test-run-form-submit') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('selector-add'));
    expect((screen.getByTestId('test-run-form-submit') as HTMLButtonElement).disabled).toBe(false);
  });

  it('returns to automated details without losing entered values', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Preserved run' } });
    fireEvent.click(screen.getByDisplayValue('automated'));
    await waitFor(() =>
      expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByTestId('test-run-form-next'));
    fireEvent.click(screen.getByTestId('test-run-form-back'));

    expect((screen.getByTestId('test-run-form-name') as HTMLInputElement).value).toBe('Preserved run');
  });

  it('shows API error when create fails', async () => {
    mockCreate.mockRejectedValueOnce(new Error('Create failed'));
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Run Fail' } });
    fireEvent.click(screen.getByTestId('selector-add'));
    fireEvent.click(screen.getByTestId('test-run-form-submit'));
    await waitFor(() => expect(screen.getByText('Create failed')).toBeTruthy());
  });
});
