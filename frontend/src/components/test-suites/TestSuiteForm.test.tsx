import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestSuiteForm from './TestSuiteForm';
import type { TestSuite } from '@/types';

const { mockCreate, mockUpdate } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('@/lib/api/test-suites', () => ({
  testSuitesApi: {
    create: mockCreate,
    update: mockUpdate,
  },
}));

describe('TestSuiteForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('shows required validation when name is empty', async () => {
    render(<TestSuiteForm projectId={1} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(screen.getByText('Name is required')).toBeTruthy();
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('creates a new test suite', async () => {
    const onSuccess = vi.fn();
    mockCreate.mockResolvedValue({
      data: { id: 7, name: 'Mobile Suite', description: 'Smoke tests' },
    });

    render(<TestSuiteForm projectId={1} onSuccess={onSuccess} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Mobile App'), { target: { value: 'Mobile Suite' } });
    fireEvent.change(screen.getByPlaceholderText('Optional description'), { target: { value: 'Smoke tests' } });

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(1, {
        name: 'Mobile Suite',
        description: 'Smoke tests',
        bambooPlanUrl: undefined,
        bambooBuildUrl: undefined,
        bitbucketUrl: undefined,
      });
    });

    expect(onSuccess).toHaveBeenCalledWith({ id: 7, name: 'Mobile Suite', description: 'Smoke tests' });
  });

  it('updates an existing test suite', async () => {
    const onSuccess = vi.fn();
    const suite: TestSuite = {
      id: 3,
      name: 'Existing',
      description: 'Old desc',
      projectId: 1,
      position: 0,
      isDefault: false,
      bambooPlanUrl: '',
      bambooBuildUrl: '',
      bitbucketUrl: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    mockUpdate.mockResolvedValue({ data: { id: 3, name: 'Updated Name' } });

    render(<TestSuiteForm projectId={1} suite={suite} onSuccess={onSuccess} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Mobile App'), { target: { value: 'Updated Name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(1, 3, expect.objectContaining({ name: 'Updated Name' }));
    });

    expect(onSuccess).toHaveBeenCalledWith({ id: 3, name: 'Updated Name' });
  });

  it('shows API error on create failure', async () => {
    mockCreate.mockRejectedValue(new Error('Failed to save test suite'));

    render(<TestSuiteForm projectId={1} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Mobile App'), { target: { value: 'Bad Suite' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(screen.getByText('Failed to save test suite')).toBeTruthy();
    });
  });

  it('calls onCancel when Cancel button is clicked', async () => {
    const onCancel = vi.fn();
    render(<TestSuiteForm projectId={1} onSuccess={vi.fn()} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
